export const CHAIN_ID = 11155111;
export const RPC_URL = import.meta.env.VITE_RPC_URL;

export const ENDERECO_FABRICA = "0xdD672f5a03D4AF91F4e0B1d85829bc2B2dC769bb";
export const BLOCO_DEPLOY = 12215962;

export const REDES_CONFIG = {
  31337: {
    chainIdHex: "0x7a69",
    nome: "Hardhat Localhost",
    rpcUrls: ["http://127.0.0.1:8545"],
    nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
  },
  11155111: {
    chainIdHex: "0xaa36a7",
    nome: "Sepolia Testnet",
    rpcUrls: ["https://rpc.sepolia.org"],
    nativeCurrency: { name: "SepoliaETH", symbol: "ETH", decimals: 18 },
  },
};