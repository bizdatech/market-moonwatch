/** US industry groups shown on the Price Flow board. Plain data shared by the server route and the page. */
export const FLOW_SECTORS: { name: string; short: string; symbols: string[] }[] = [
  { name: "Semiconductors", short: "SEMI", symbols: ["NVDA", "AVGO", "AMD", "TSM", "MU", "QCOM", "INTC", "AMAT", "ASML", "ARM", "LRCX", "MRVL"] },
  { name: "Software & Cloud", short: "SOFT", symbols: ["MSFT", "ORCL", "CRM", "ADBE", "NOW", "PLTR", "PANW", "SNOW", "INTU", "CRWD", "DDOG", "NET"] },
  { name: "Internet & Media", short: "NET", symbols: ["GOOGL", "META", "AMZN", "NFLX", "DIS", "UBER", "SPOT", "SHOP", "ABNB", "BKNG", "RDDT", "PINS"] },
  { name: "Hardware & Devices", short: "HARD", symbols: ["AAPL", "DELL", "CSCO", "IBM", "ANET", "HPQ", "SMCI", "WDC", "STX", "HPE", "NTAP", "GLW"] },
  { name: "EV & Autos", short: "AUTO", symbols: ["TSLA", "GM", "F", "RIVN", "LCID", "NIO", "TM", "STLA", "HMC", "XPEV", "LI", "RACE"] },
  { name: "Banks & Finance", short: "FIN", symbols: ["JPM", "BAC", "GS", "MS", "WFC", "C", "SCHW", "SOFI", "BLK", "USB", "PNC", "BX"] },
  { name: "Payments & Fintech", short: "PAY", symbols: ["V", "MA", "AXP", "PYPL", "COIN", "HOOD", "XYZ", "AFRM", "COF", "NU", "TOST", "UPST"] },
  { name: "Healthcare & Pharma", short: "HLTH", symbols: ["LLY", "UNH", "JNJ", "ABBV", "MRK", "PFE", "TMO", "ISRG", "AMGN", "GILD", "BMY", "VRTX"] },
  { name: "Energy", short: "ENGY", symbols: ["XOM", "CVX", "COP", "SLB", "OXY", "EOG", "MPC", "KMI", "PSX", "VLO", "WMB", "HAL"] },
  { name: "Industrials & Defense", short: "INDU", symbols: ["CAT", "GE", "BA", "RTX", "LMT", "HON", "DE", "UPS", "GD", "NOC", "UNP", "FDX"] },
  { name: "Retail & Consumer", short: "CONS", symbols: ["WMT", "COST", "HD", "NKE", "MCD", "SBUX", "TGT", "PG", "LOW", "TJX", "KO", "PEP"] },
  { name: "Utilities & Real Estate", short: "UTIL", symbols: ["NEE", "SO", "DUK", "VST", "CEG", "PLD", "AMT", "EQIX", "AEP", "D", "SPG", "O"] },
];
export const FLOW_SYMBOLS = FLOW_SECTORS.flatMap((s) => s.symbols);
