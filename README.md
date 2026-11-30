# RachaAí

DApp para dividir as contas de uma república ou de um grupo de amigos. Cada despesa fica registrada na blockchain (rede de teste Sepolia), e todos os membros podem ver o histórico e saber quem deve quanto a quem. Ninguém consegue editar nada depois.

A DApp **só registra valores**. Ela não movimenta ETH: o pagamento acontece por fora (Pix, por exemplo) e o credor confirma na DApp que recebeu.

Projeto final da disciplina INF17402 (Blockchains e Smart Contracts) — UFES.

| Autor | Papel |
|---|---|
| Ricardo Modenese | Contratos em Solidity, testes unitários, deploy e verificação na Sepolia |
| Kaio Lima | Front-end em React, integração com a MetaMask e o RPC, eventos ao vivo e hospedagem na Vercel |

> **Status: Fase 3 em andamento.** Contratos implantados e verificados na Sepolia, front-end integrado em React + `ethers.js` v6. Testes ponta a ponta com duas carteiras em andamento.

| Item | Link / Valor |
|---|---|
| **DApp em Produção (Vercel)** | [https://racha-ai-gamma.vercel.app](https://racha-ai-gamma.vercel.app) |
| **Fábrica na Sepolia (Etherscan, código verificado)** | [0xdD672f5a03D4AF91F4e0B1d85829bc2B2dC769bb](https://sepolia.etherscan.io/address/0xdD672f5a03D4AF91F4e0B1d85829bc2B2dC769bb#code) |
| **Endereço da Fábrica** | `0xdD672f5a03D4AF91F4e0B1d85829bc2B2dC769bb` |
| **Bloco de Deploy** | `12215962` |
| **Rede** | Ethereum Sepolia (`chainId: 11155111`) |

---

## Requisitos da disciplina

| Requisito | Onde está |
|---|---|
| 1. DApp acessível por http, contratos na Sepolia e código no GitHub | [racha-ai-gamma.vercel.app](https://racha-ai-gamma.vercel.app), fábrica verificada no Etherscan (links acima) e este repositório |
| 2. Modifiers | `nomeValido`, `grupoExiste`, `somenteMembroDoGrupo` e `temConvite` (Fábrica); `onlyFactory`, `naoEhMembro`, `cabeMaisUm`, `somenteMembro` e `valorPositivo` (Grupo) |
| 3. Eventos capturados pela interface | 5 eventos ([lista](#eventos)). O front mostra um toast e atualiza saldos e histórico (`frontend/src/hooks/useFabrica.js` e `useGrupo.js`) |
| 4. Contract Factory | `criarGrupo` executa `new Grupo(...)`, e a fábrica chama `adicionarMembro`, `saldoDe` e `ehMembro` do contrato filho ([detalhes](#onde-a-fábrica-chama-o-contrato-filho)) |
| 5. Testes unitários | 28 testes em Mocha + Chai, com 100% das linhas cobertas ([detalhes](#testes)) |

---

## Como usar a DApp

1. Instale a extensão **MetaMask** no navegador e crie uma carteira (de preferência uma só para testes).
2. Pegue um pouco de **Sepolia ETH** grátis num faucet (por exemplo, o da Alchemy ou o do Google Cloud). Ele paga o gas das transações.
3. Abra [racha-ai-gamma.vercel.app](https://racha-ai-gamma.vercel.app) e clique em **Conectar**. Se a MetaMask estiver em outra rede, a DApp pede a troca para a Sepolia.
4. Em **Meus grupos**, crie um grupo (por exemplo, "Rep Centro").
5. Abra o grupo e **convide** o endereço de outra carteira. Ela vê o convite em **Convites pendentes** e aceita.
6. Registre uma **despesa**: descrição, valor em R$ e quem participa. Os outros membros recebem um aviso na hora.
7. Em **Quem deve a quem**, o credor clica em **Confirmar que recebi** depois de receber o Pix, e a dívida é descontada.

---

## Arquitetura

Um contrato principal, `FabricaDeGrupos`, segue o padrão **Contract Factory**: ele cria um contrato `Grupo` para cada república e depois faz chamadas a esse contrato.

```
                 Interface web (React + ethers.js)
                   │ transações            ▲ eventos ao vivo
                   ▼                       │
          ┌──────────────────┐             │
          │ FabricaDeGrupos  │─────────────┤
          └──────────────────┘             │
            │ new Grupo(...)               │
            │ adicionarMembro · saldoDe · ehMembro
            ▼                              │
     ┌──────────┐ ┌──────────┐ ┌──────────┐│
     │ Grupo #1 │ │ Grupo #2 │ │ Grupo #N │┘
     └──────────┘ └──────────┘ └──────────┘
```

A interface fala com a fábrica para criar grupos e aceitar convites, e fala direto com cada `Grupo` para registrar despesas e quitações. As transações são assinadas pela **MetaMask**, enquanto um provedor RPC dedicado da Sepolia (**Alchemy**) realiza as leituras, consulta o histórico via `queryFilter` e escuta eventos em tempo real.

Os valores são guardados em **centavos de real** (`uint256`), porque o Solidity não tem números decimais. Por exemplo, R$ 12,34 vira `1234`.

### Onde a fábrica chama o contrato filho

| Onde | Chamada |
|---|---|
| `aceitarConvite` | `Grupo(grupo).adicionarMembro(msg.sender)` |
| `resumoDoUsuario` | `Grupo(g).saldoDe(u)` |
| modifier `somenteMembroDoGrupo` | `Grupo(grupo).ehMembro(msg.sender)` |

---

## Contratos

### `FabricaDeGrupos.sol`

| Função | Quem chama | Modifiers | Evento |
|---|---|---|---|
| `criarGrupo(string nome)` | qualquer um | `nomeValido` | `GrupoCriado` |
| `convidar(address grupo, address convidado)` | membro do grupo | `grupoExiste`, `somenteMembroDoGrupo` | `ConviteEnviado` |
| `aceitarConvite(address grupo)` | o convidado | `grupoExiste`, `temConvite` | `MembroAdicionado` (sai do Grupo) |
| `getGruposDoUsuario(address u)` | view | — | — |
| `getTodosGrupos()` | view | — | — |
| `resumoDoUsuario(address u)` → `(address[], int256[])` | view | — | — |

Getters públicos: `grupos(i)`, `ehGrupo(addr)` e `convitePendente(grupo, convidado)`.

### `Grupo.sol`

| Função | Quem chama | Modifiers | Evento |
|---|---|---|---|
| `constructor(nome, criador, fabrica)` | a fábrica | — | `MembroAdicionado` |
| `adicionarMembro(address m)` | só a fábrica | `onlyFactory`, `naoEhMembro`, `cabeMaisUm` | `MembroAdicionado` |
| `adicionarDespesa(string descricao, uint256 valor, address[] participantes)` | membro | `somenteMembro`, `valorPositivo` | `DespesaAdicionada` |
| `confirmarQuitacao(address devedor, uint256 valor)` | o credor | `somenteMembro`, `valorPositivo` | `DividaQuitada` |
| `getMembros()`, `getDespesas()`, `totalDespesas()` | view | — | — |
| `saldoDe(address m)` → `int256` (positivo = tem a receber) | view | — | — |
| `getDividas()` → `(address[] devedores, address[] credores, uint256[] valores)` | view | — | — |

Getters públicos: `nome`, `criador`, `fabrica`, `ehMembro(addr)`, `divida(devedor, credor)` e `MAX_MEMBROS` (20).

### Eventos

| Contrato | Evento |
|---|---|
| Fábrica | `GrupoCriado(address indexed grupo, address indexed criador, string nome)` |
| Fábrica | `ConviteEnviado(address indexed grupo, address indexed convidado, address indexed quemConvidou)` |
| Grupo | `MembroAdicionado(address indexed membro)` |
| Grupo | `DespesaAdicionada(uint256 indexed id, address indexed pagador, uint256 valor, string descricao, address[] participantes)` |
| Grupo | `DividaQuitada(address indexed devedor, address indexed credor, uint256 valor)` |

Os campos `indexed` permitem filtrar eventos por valor: por exemplo, `fabrica.filters.ConviteEnviado(null, meuEndereco)` busca só os convites enviados para um endereço. Strings e arrays não são `indexed`, porque nesse caso o evento guardaria só o hash, e o front não conseguiria ler o texto.

### Mensagens de erro

São estas as mensagens que o front exibe quando uma transação reverte. Elas estão sem acento porque o Solidity só aceita acento em strings marcadas com `unicode"..."`.

| Onde | Contrato | Mensagem |
|---|---|---|
| modifier `nomeValido` | Fábrica | `Nome vazio` |
| modifier `grupoExiste` | Fábrica | `Grupo inexistente` |
| modifier `somenteMembroDoGrupo` | Fábrica | `Somente membros` |
| modifier `temConvite` | Fábrica | `Sem convite` |
| `convidar` | Fábrica | `Ja eh membro` |
| modifier `onlyFactory` | Grupo | `Somente a fabrica` |
| modifier `naoEhMembro` | Grupo | `Ja eh membro` |
| modifier `cabeMaisUm` | Grupo | `Grupo cheio` |
| modifier `somenteMembro` | Grupo | `Somente membros` |
| modifier `valorPositivo` | Grupo | `Valor deve ser positivo` |
| `adicionarDespesa` | Grupo | `Sem participantes` |
| `adicionarDespesa` | Grupo | `Participante nao eh membro` |
| `adicionarDespesa` | Grupo | `Participantes repetidos` |
| `confirmarQuitacao` | Grupo | `Valor maior que a divida` |

### Regras de negócio

1. **Divisão:** `parte = valor / n`. O resto (`valor % n`) fica com o pagador. Por exemplo, numa despesa de R$ 100,00 entre 3 pessoas (incluindo o pagador), cada um dos outros dois deve R$ 33,33, e o R$ 0,01 que sobra fica com o pagador.
2. **Pagador fora da lista:** se o pagador não estiver entre os participantes, cada participante deve a parte inteira a ele.
3. **Soma zero:** a soma de `saldoDe` de todos os membros é sempre zero.
4. **Participantes:** a lista não pode ser vazia, todos precisam ser membros e ninguém pode aparecer duas vezes.
5. **Quitação:** é confirmada pelo **credor** (quem recebeu o Pix), e nunca acima do valor devido.

### Limitações conhecidas

- **Histórico de quitações:** o plano gratuito da Alchemy limita o intervalo de blocos de cada consulta de eventos (`eth_getLogs`). Por isso o front busca as quitações (`DividaQuitada`) só nos últimos ~100 blocos (cerca de 20 minutos na Sepolia). As despesas não têm esse limite, porque vêm do storage (`getDespesas()`). **Saldos e dívidas estão sempre corretos**, porque são lidos do storage (`saldoDe`, `getDividas`).
- **Compensação de dívidas só na interface:** o contrato guarda as dívidas nos dois sentidos (se A deve R$ 100,00 a B e B deve R$ 30,00 a A, ficam as duas). O front mostra só a diferença ("A deve R$ 70,00 para B"), e o credor confirma esse valor líquido. Os saldos não mudam, porque o `saldoDe` já é líquido. A compensação dentro do contrato fica como próximo passo.

---

## Como rodar os contratos

Requisitos: Node.js 22 ou mais recente e npm.

```bash
cd contracts
npm install
```

| Comando | O que faz |
|---|---|
| `npm run compile` | Compila os contratos |
| `npm run abi` | Compila e copia a ABI para `frontend/src/abi/` |
| `npm test` | Roda os 28 testes unitários |
| `npm run coverage` | Gera o relatório de cobertura dos testes |
| `npm run node` | Sobe uma blockchain local em `localhost:8545` (chainId 31337) |

### Variáveis de ambiente dos contratos (só para deploy na Sepolia)

Para compilar e testar localmente, não é preciso nenhuma variável de ambiente. Para o deploy na Sepolia:

```bash
cp .env.example .env   # e preencha os valores
```

| Variável | Para quê |
|---|---|
| `SEPOLIA_RPC_URL` | URL RPC da Sepolia (Alchemy ou Infura) |
| `PRIVATE_KEY` | Chave privada da carteira **exclusiva do projeto** |
| `ETHERSCAN_API_KEY` | Verificação do contrato com `npx hardhat verify` |

> O arquivo `.env` está no `.gitignore` e **nunca** deve ser commitado. Use uma carteira criada só para o projeto, nunca uma com dinheiro de verdade.

### Deploy na Sepolia

```bash
npx hardhat run scripts/deploy.js --network sepolia
npx hardhat verify --network sepolia <ENDERECO_DA_FABRICA>
```

O script espera 5 confirmações e imprime `ENDERECO_FABRICA`, `BLOCO_DEPLOY` e `CHAIN_ID`, que devem ser copiados para `frontend/src/config.js`. No fim, ele mostra também o link do Etherscan e o comando de verificação já preenchido.

### Ferramentas (Contratos)

- **Hardhat 2** com `@nomicfoundation/hardhat-toolbox`, que traz Mocha + Chai, `ethers.js` v6, cobertura e verificação no Etherscan.
- **Solidity 0.8.28**, com o otimizador ligado (200 runs).

---

## Testes

```bash
cd contracts
npm test            # 28 testes
npm run coverage    # relatório de cobertura (abre em coverage/index.html)
```

| Arquivo | Testes | Como testa |
|---|---|---|
| `test/FabricaDeGrupos.test.js` | 12 | Integração real: a fábrica cria grupos de verdade, e os testes conferem o estado nos dois contratos |
| `test/Grupo.test.js` | 16 | O `Grupo` isolado, com uma conta comum fazendo o papel da fábrica, para testar as regras de divisão, quitação e `getDividas` sem depender dela |

Nos testes da fábrica, os títulos marcados com **(M)** testam um modifier, e os marcados com **(E)** testam um evento (requisitos 2 e 3). Destaques:

- **Teste 7 da fábrica** (`aceitar torna o convidado membro no Grupo`): a transação vai para a fábrica, mas o evento `MembroAdicionado` sai do Grupo. Isso prova que a fábrica chamou o contrato filho (requisito 4).
- **Soma zero:** depois de várias despesas e quitações, a soma de `saldoDe` de todos os membros continua zero.
- **Segurança:** o devedor não consegue apagar a própria dívida, um participante não pode ser cobrado duas vezes na mesma despesa, e ninguém chama `adicionarMembro` sem passar pela fábrica.

Ferramentas: `loadFixture` (cada teste começa de um estado limpo), `revertedWith` (confere a mensagem do `require`) e `emit(...).withArgs(...)` (confere o evento e os argumentos).

| Contrato | Linhas | Funções | Branches |
|---|---|---|---|
| `FabricaDeGrupos.sol` | 100% | 100% | 100% |
| `Grupo.sol` | 100% | 100% | 94,74% |
| **Total** | **100%** | **100%** | **96,55%** |

**Vídeo dos testes:** *(link a adicionar)*

---

## Como rodar o front-end

Requisitos: Node.js 22 ou mais recente, npm e extensão **MetaMask** instalada no navegador com saldo em **Sepolia ETH**.

```bash
cd frontend
npm install
cp .env.example .env   # preencha VITE_RPC_URL com sua URL HTTPS da Sepolia (Alchemy/Infura)
npm run dev
```

| Variável | Para quê |
|---|---|
| `VITE_RPC_URL` | URL RPC da Sepolia usada pelo provedor de leitura, `queryFilter` e listeners de eventos |

Os parâmetros da rede e do contrato implantado (`CHAIN_ID`, `ENDERECO_FABRICA` e `BLOCO_DEPLOY`) ficam configurados em `frontend/src/config.js`.

### Rodar tudo localmente (sem a Sepolia)

1. Terminal 1: `cd contracts && npm run node`. Sobe uma blockchain local e imprime 20 contas de teste com as chaves privadas.
2. Terminal 2: `cd contracts && npx hardhat run scripts/deploy.js --network localhost`.
3. Em `frontend/src/config.js`, troque `CHAIN_ID` para `31337`, `ENDERECO_FABRICA` para o endereço impresso e `BLOCO_DEPLOY` para `0`.
4. Em `frontend/.env`, use `VITE_RPC_URL=http://127.0.0.1:8545` e rode `npm run dev`.
5. Na MetaMask, importe duas das contas de teste pelas chaves privadas e adicione a rede local (`http://127.0.0.1:8545`, chainId 31337).

> Não commite o `config.js` com os valores locais: a versão publicada aponta para a Sepolia.

---

## Capturas de tela

### Tela Meus Grupos e Convites Pendentes
![Tela Meus Grupos](docs/prints/printscreen_1.png)

### Tela do Grupo (Saldos, Despesas, Dívidas e Histórico)
![Tela do Grupo](docs/prints/printscreen_2.png)

---

## Estrutura do repositório

```
rachaAi/
├── contracts/                  ← projeto Hardhat
│   ├── contracts/
│   │   ├── FabricaDeGrupos.sol
│   │   └── Grupo.sol
│   ├── scripts/
│   │   ├── deploy.js           ← deploy da fábrica e impressão do bloco
│   │   └── exportar-abi.js     ← copia a ABI para o front
│   ├── test/                   ← 28 testes unitários (Mocha + Chai)
│   ├── hardhat.config.js
│   └── .env.example
├── frontend/                   ← interface React (Vite) + ethers.js v6
│   ├── src/
│   │   ├── abi/                ← FabricaDeGrupos.json e Grupo.json
│   │   ├── components/         ← Cabecalho, ConectarCarteira, NovaDespesa, QuemDeveAQuem, Historico
│   │   ├── hooks/              ← useCarteira, useFabrica, useGrupo
│   │   ├── pages/              ← MeusGrupos, Grupo
│   │   ├── utils/              ← formatadores (centavos ↔ R$, endereços e erros)
│   │   └── config.js           ← endereço da fábrica, bloco de deploy e chainId
│   ├── .env.example
│   └── vercel.json
├── docs/
│   └── prints/                 ← capturas de tela da DApp
├── .gitignore
└── README.md
```

---

## Fluxo de trabalho

- Um branch por tarefa (ex.: `feat/grupo-despesas`, `feat/integracao-sepolia`), com Pull Request para a `main`.
- **Ninguém faz merge do próprio código:** todo PR é revisado pela outra pessoa da dupla.
- Quando mudar uma assinatura de função ou de evento, rode `npm run abi` e inclua a ABI atualizada **no mesmo PR**.
- Depois do deploy na Sepolia, qualquer mudança nos contratos exige um novo deploy e a atualização do endereço da fábrica e do bloco do deploy no front.

---

## Andamento

| Fase | Período | Status |
|---|---|---|
| 0 · Preparação | 16–17/nov | ✅ Estrutura, Hardhat configurado, esqueleto dos contratos e ABI v0 |
| 1 · Construção | 18–23/nov | ✅ Lógica dos contratos, 28 testes unitários e telas do front-end |
| 2 · Deploy e integração | 24–28/nov | ✅ Deploy e verificação na Sepolia, integração RPC e publicação na Vercel |
| 3 · Testes ponta a ponta | 29/nov–01/dez | 🔄 Fluxo completo com duas carteiras na Sepolia |
| 4 · Entrega | 02/dez | 🔄 Revisão final e envio do formulário |