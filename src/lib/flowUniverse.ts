/** US industry groups shown on the Price Flow board. Plain data shared by the server route and the page. */
export const FLOW_SECTORS: { name: string; short: string; symbols: string[] }[] = [
  { name: "Semiconductors", short: "SEMI", symbols: ["NVDA", "AVGO", "AMD", "TSM", "MU", "QCOM", "INTC", "AMAT"] },
  { name: "Software & Cloud", short: "SOFT", symbols: ["MSFT", "ORCL", "CRM", "ADBE", "NOW", "PLTR", "PANW", "SNOW"] },
  { name: "Internet & Media", short: "NET", symbols: ["GOOGL", "META", "AMZN", "NFLX", "DIS", "UBER", "SPOT", "SHOP"] },
  { name: "Hardware & Devices", short: "HARD", symbols: ["AAPL", "DELL", "CSCO", "IBM", "ANET", "HPQ", "SMCI", "WDC"] },
  { name: "EV & Autos", short: "AUTO", symbols: ["TSLA", "GM", "F", "RIVN", "LCID", "NIO", "TM", "STLA"] },
  { name: "Banks & Finance", short: "FIN", symbols: ["JPM", "BAC", "GS", "MS", "WFC", "C", "SCHW", "SOFI"] },
  { name: "Payments & Fintech", short: "PAY", symbols: ["V", "MA", "AXP", "PYPL", "COIN", "HOOD", "XYZ", "AFRM"] },
  { name: "Healthcare & Pharma", short: "HLTH", symbols: ["LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "TMO", "ISRG"] },
  { name: "Energy", short: "ENGY", symbols: ["XOM", "CVX", "COP", "SLB", "OXY", "EOG", "MPC", "KMI"] },
  { name: "Industrials & Defense", short: "INDU", symbols: ["CAT", "GE", "BA", "RTX", "LMT", "HON", "DE", "UPS"] },
  { name: "Retail & Consumer", short: "CONS", symbols: ["WMT", "COST", "HD", "NKE", "MCD", "SBUX", "TGT", "PG"] },
  { name: "Utilities & Real Estate", short: "UTIL", symbols: ["NEE", "SO", "DUK", "VST", "CEG", "PLD", "AMT", "EQIX"] },
];
export const FLOW_SYMBOLS = FLOW_SECTORS.flatMap((s) => s.symbols);
