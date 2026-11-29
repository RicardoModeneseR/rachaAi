import { useState, useEffect, useCallback, useMemo } from "react";
import { ethers } from "ethers";
import toast from "react-hot-toast";
import FabricaArtifact from "../abi/FabricaDeGrupos.json";
import GrupoArtifact from "../abi/Grupo.json";
import { ENDERECO_FABRICA, RPC_URL } from "../config";
import { extrairErroRevert } from "../utils/formatadores";

const ABI_FABRICA = FabricaArtifact.abi || FabricaArtifact;
const ABI_GRUPO = GrupoArtifact.abi || GrupoArtifact;

export function useFabrica(conta, signer) {
  const [grupos, setGrupos] = useState([]);
  const [convites, setConvites] = useState([]);
  const [carregando, setCarregando] = useState(false);

  const provider = useMemo(() => {
    const p = new ethers.JsonRpcProvider(RPC_URL);
    p.pollingInterval = 5000;
    return p;
  }, []);

  const fabricaLeitura = useMemo(() => {
    return new ethers.Contract(ENDERECO_FABRICA, ABI_FABRICA, provider);
  }, [provider]);

  const carregarDados = useCallback(async () => {
    if (!conta) {
      setGrupos([]);
      setConvites([]);
      return;
    }
    setCarregando(true);
    try {
      // 1. Carrega grupos do usuário e seus respectivos saldos
      const [enderecos, saldos] = await fabricaLeitura.resumoDoUsuario(conta);
      const listaGrupos = await Promise.all(
        enderecos.map(async (addr, idx) => {
          const grupoContract = new ethers.Contract(addr, ABI_GRUPO, provider);
          const nome = await grupoContract.nome();
          return {
            endereco: addr,
            nome,
            saldo: saldos[idx],
          };
        })
      );
      setGrupos(listaGrupos);

      // 2. Verifica convites pendentes entre todos os grupos criados na fábrica (sem limite de blocos RPC)
      const todosGrupos = await fabricaLeitura.getTodosGrupos();
      const pendentes = [];
      for (const addrGrupo of todosGrupos) {
        const aindaPendente = await fabricaLeitura.convitePendente(
          addrGrupo,
          conta
        );
        if (aindaPendente) {
          const grupoContract = new ethers.Contract(
            addrGrupo,
            ABI_GRUPO,
            provider
          );
          const nome = await grupoContract.nome();
          pendentes.push({ endereco: addrGrupo, nome });
        }
      }
      setConvites(pendentes);
    } catch (err) {
      console.error("Erro ao carregar dados da fábrica:", err);
    } finally {
      setCarregando(false);
    }
  }, [conta, fabricaLeitura, provider]);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  // Listeners ao vivo na tela Meus Grupos + cleanup ao sair
  useEffect(() => {
    if (!conta) return;
    let ativo = true;

    const onConviteEnviado = async (grupoAddr, convidado) => {
      if (!ativo) return;
      if (convidado.toLowerCase() === conta.toLowerCase()) {
        toast("Você recebeu um novo convite de grupo!", {
          icon: "📩",
          id: `convite-${grupoAddr}-${convidado}`,
        });
        await carregarDados();
      }
    };

    const onGrupoCriado = async (grupoAddr, criador, nome) => {
      if (!ativo) return;
      if (criador.toLowerCase() === conta.toLowerCase()) {
        toast.success(`Grupo "${nome}" criado!`, {
          id: `grupo-criado-${grupoAddr}`,
        });
        await carregarDados();
      }
    };

    fabricaLeitura.on("ConviteEnviado", onConviteEnviado);
    fabricaLeitura.on("GrupoCriado", onGrupoCriado);

    return () => {
      ativo = false;
      fabricaLeitura.removeAllListeners();
    };
  }, [conta, fabricaLeitura, carregarDados]);

  const criarGrupo = async (nome) => {
    if (!signer) return false;
    const toastId = toast.loading("Aguardando confirmação...");
    try {
      const fabricaEscrita = fabricaLeitura.connect(signer);
      const tx = await fabricaEscrita.criarGrupo(nome.trim());
      await tx.wait();
      toast.dismiss(toastId);
      await carregarDados();
      return true;
    } catch (err) {
      toast.error(extrairErroRevert(err), { id: toastId });
      return false;
    }
  };

  const aceitarConvite = async (enderecoGrupo) => {
    if (!signer) return false;
    const toastId = toast.loading("Aguardando confirmação...");
    try {
      const fabricaEscrita = fabricaLeitura.connect(signer);
      const tx = await fabricaEscrita.aceitarConvite(enderecoGrupo);
      await tx.wait();
      toast.success("Convite aceito!", { id: toastId });
      await carregarDados();
      return true;
    } catch (err) {
      toast.error(extrairErroRevert(err), { id: toastId });
      return false;
    }
  };

  return {
    grupos,
    convites,
    carregando,
    criarGrupo,
    aceitarConvite,
    recarregar: carregarDados,
  };
}