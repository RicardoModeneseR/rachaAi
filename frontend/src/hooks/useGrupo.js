import { useState, useEffect, useCallback, useMemo } from "react";
import { ethers } from "ethers";
import toast from "react-hot-toast";
import FabricaArtifact from "../abi/FabricaDeGrupos.json";
import GrupoArtifact from "../abi/Grupo.json";
import { ENDERECO_FABRICA, BLOCO_DEPLOY, RPC_URL } from "../config";
import { abreviarEndereco, centavosParaReal, extrairErroRevert } from "../utils/formatadores";

const ABI_FABRICA = FabricaArtifact.abi || FabricaArtifact;
const ABI_GRUPO = GrupoArtifact.abi || GrupoArtifact;

// Consulta eventos em janelas de 10 blocos para respeitar o limite do plano Free da Alchemy
async function queryFilterPaginado(contrato, evento, provider, maxBlocos = 100) {
  try {
    const blocoAtual = await provider.getBlockNumber();
    const inicioGeral = Math.max(BLOCO_DEPLOY, blocoAtual - maxBlocos + 1);
    const resultados = [];

    for (let fim = blocoAtual; fim >= inicioGeral; fim -= 10) {
      const inicio = Math.max(inicioGeral, fim - 9);
      const logs = await contrato.queryFilter(evento, inicio, fim);
      resultados.push(...logs);
    }
    return resultados;
  } catch (err) {
    console.warn(`Aviso ao buscar logs de ${evento}:`, err);
    return [];
  }
}

// Compensa dívidas nos dois sentidos: se A deve 1.016,56 a B e B deve 50,00 a A,
// mostra só "A deve 966,56 a B". O contrato continua guardando as duas,
// e o saldoDe já é líquido, então os saldos não mudam.
function compensarDividas(lista) {
  const resultado = [];
  const vistos = new Set();

  for (const d of lista) {
    if (vistos.has(`${d.devedor}|${d.credor}`)) continue;

    const inversa = lista.find(
      (x) => x.devedor === d.credor && x.credor === d.devedor
    );
    const contra = inversa ? inversa.valor : 0n;
    vistos.add(`${d.devedor}|${d.credor}`);
    vistos.add(`${d.credor}|${d.devedor}`);

    if (d.valor > contra) {
      resultado.push({ devedor: d.devedor, credor: d.credor, valor: d.valor - contra });
    } else if (contra > d.valor) {
      resultado.push({ devedor: d.credor, credor: d.devedor, valor: contra - d.valor });
    }
    // valores iguais se anulam e não aparecem
  }
  return resultado;
}

export function useGrupo(enderecoGrupo, conta, signer) {
  const [nome, setNome] = useState("");
  const [membros, setMembros] = useState([]);
  const [dividas, setDividas] = useState([]);
  const [historico, setHistorico] = useState([]);
  const [carregando, setCarregando] = useState(true);

  const provider = useMemo(() => {
    const p = new ethers.JsonRpcProvider(RPC_URL);
    p.pollingInterval = 5000;
    return p;
  }, []);

  const grupoLeitura = useMemo(() => {
    if (!enderecoGrupo) return null;
    return new ethers.Contract(enderecoGrupo, ABI_GRUPO, provider);
  }, [enderecoGrupo, provider]);

  const fabricaLeitura = useMemo(() => {
    return new ethers.Contract(ENDERECO_FABRICA, ABI_FABRICA, provider);
  }, [provider]);

  const carregarDados = useCallback(async () => {
    if (!grupoLeitura) return;
    setCarregando(true);
    try {
      const [nomeGrupo, listaMembros] = await Promise.all([
        grupoLeitura.nome(),
        grupoLeitura.getMembros(),
      ]);
      setNome(nomeGrupo);

      // Saldos individuais
      const membrosComSaldo = await Promise.all(
        listaMembros.map(async (addr) => ({
          endereco: addr,
          saldo: await grupoLeitura.saldoDe(addr),
        }))
      );
      setMembros(membrosComSaldo);

      // Busca todas as dívidas ativas em uma única chamada RPC
      const [devedores, credores, valores] = await grupoLeitura.getDividas();
      const listaDividas = devedores.map((devedor, k) => ({
        devedor,
        credor: credores[k],
        valor: valores[k],
      }));
      setDividas(compensarDividas(listaDividas));

      // Histórico de despesas direto do storage (sem limite de blocos) + quitações via queryFilter paginado
      const [despesasContrato, evQuitacoes] = await Promise.all([
        grupoLeitura.getDespesas(),
        queryFilterPaginado(grupoLeitura, "DividaQuitada", provider),
      ]);

      // "ordem" usa a mesma unidade nos dois tipos: horário do bloco, em segundos.
      // (d.data é o block.timestamp gravado pelo contrato; para a quitação, buscamos o bloco do evento.)
      const quitacoesComHorario = await Promise.all(
        evQuitacoes.map(async (ev) => ({
          tipo: "QUITACAO",
          ordem: Number((await ev.getBlock()).timestamp),
          txHash: ev.transactionHash,
          devedor: ev.args.devedor,
          credor: ev.args.credor,
          valor: ev.args.valor,
        }))
      );

      const itensHistorico = [
        ...despesasContrato.map((d) => ({
          tipo: "DESPESA",
          ordem: Number(d.data),
          txHash: `despesa-${d.id.toString()}`,
          descricao: d.descricao,
          pagador: d.pagador,
          valor: d.valor,
          participantes: [...d.participantes],
        })),
        ...quitacoesComHorario,
      ];

      // Mais recentes primeiro
      itensHistorico.sort((a, b) => b.ordem - a.ordem);
      setHistorico(itensHistorico);
    } catch (err) {
      console.error("Erro ao carregar grupo:", err);
      toast.error("Não foi possível carregar os dados do grupo.", {
        id: "erro-carregar-grupo",
      });
    } finally {
      setCarregando(false);
    }
  }, [grupoLeitura, provider]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // Listeners ao vivo do Grupo + cleanup obrigatório
  useEffect(() => {
    if (!grupoLeitura) return;
    let ativo = true;

    const onDespesaAdicionada = async (id, pagador, valor, descricao) => {
      if (!ativo) return;
      toast(
        `${abreviarEndereco(pagador)} adicionou "${descricao} - ${centavosParaReal(valor)}"`,
        { icon: "💸", id: `despesa-${id.toString()}` }
      );
      await carregarDados();
    };

    const onDividaQuitada = async (devedor, credor, valor, event) => {
      if (!ativo) return;
      const hash = event?.log?.transactionHash || `${devedor}-${credor}-${valor}`;
      toast(
        `${abreviarEndereco(credor)} confirmou recebimento de ${centavosParaReal(valor)} de ${abreviarEndereco(devedor)}`,
        { icon: "✅", id: `quitacao-${hash}` }
      );
      await carregarDados();
    };

    const onMembroAdicionado = async (novoMembro) => {
      if (!ativo) return;
      toast(`${abreviarEndereco(novoMembro)} entrou no grupo!`, {
        icon: "👋",
        id: `membro-${novoMembro}`,
      });
      await carregarDados();
    };

    grupoLeitura.on("DespesaAdicionada", onDespesaAdicionada);
    grupoLeitura.on("DividaQuitada", onDividaQuitada);
    grupoLeitura.on("MembroAdicionado", onMembroAdicionado);

    return () => {
      ativo = false;
      grupoLeitura.removeAllListeners();
    };
  }, [grupoLeitura, carregarDados]);

  const convidarMembro = async (enderecoConvidado) => {
    if (!signer) return false;
    const toastId = toast.loading("Aguardando confirmação...");
    try {
      const fabricaEscrita = fabricaLeitura.connect(signer);
      const tx = await fabricaEscrita.convidar(enderecoGrupo, enderecoConvidado.trim());
      await tx.wait();
      toast.success("Convite enviado!", { id: toastId });
      return true;
    } catch (err) {
      toast.error(extrairErroRevert(err), { id: toastId });
      return false;
    }
  };

  const adicionarDespesa = async (descricao, valorCentavos, participantes) => {
    if (!signer || !grupoLeitura) return false;
    const toastId = toast.loading("Aguardando confirmação...");
    try {
      const grupoEscrita = grupoLeitura.connect(signer);
      const tx = await grupoEscrita.adicionarDespesa(
        descricao.trim(),
        valorCentavos,
        participantes
      );
      await tx.wait();
      toast.dismiss(toastId);
      return true;
    } catch (err) {
      toast.error(extrairErroRevert(err), { id: toastId });
      return false;
    }
  };

  const confirmarQuitacao = async (devedor, valorCentavos) => {
    if (!signer || !grupoLeitura) return false;
    const toastId = toast.loading("Aguardando confirmação...");
    try {
      const grupoEscrita = grupoLeitura.connect(signer);
      const tx = await grupoEscrita.confirmarQuitacao(devedor, valorCentavos);
      await tx.wait();
      toast.dismiss(toastId);
      return true;
    } catch (err) {
      toast.error(extrairErroRevert(err), { id: toastId });
      return false;
    }
  };

  return {
    nome,
    membros,
    dividas,
    historico,
    carregando,
    convidarMembro,
    adicionarDespesa,
    confirmarQuitacao,
  };
}