import React, { useState, useEffect, useRef } from 'react';
import { ethers } from 'ethers';
import { 
  Activity, 
  Wallet, 
  Terminal, 
  ArrowDownLeft, 
  ArrowUpRight, 
  CheckCircle, 
  XCircle, 
  AlertTriangle, 
  TrendingUp, 
  Plus, 
  Search, 
  Settings, 
  Coins, 
  Fuel, 
  RefreshCw, 
  Bell, 
  Play, 
  Square, 
  ExternalLink,
  Info,
  DollarSign,
  AlertCircle
} from 'lucide-react';

const RPC_URL = 'https://rpc.ritualfoundation.org';
const EXPLORER_URL = 'https://explorer.ritualfoundation.org';

// A simple seedable Linear Congruential Generator (PRNG) to ensure consistent mock history for each address
function createRandom(seedString) {
  let seed = 0;
  for (let i = 0; i < seedString.length; i++) {
    seed = (seed << 5) - seed + seedString.charCodeAt(i);
    seed |= 0; // Convert to 32bit integer
  }
  let state = Math.abs(seed) || 1;
  return function() {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const STANDARD_TOKENS = [
  { name: 'USDC', address: '0xbded32f8bbeac3d5519308616cc245a94d420c79', decimals: 18, logo: '💵' },
  { name: 'ETH', address: '0x140ddeccf91915daf62c0e7cc158e9454864b6f3', decimals: 18, logo: '🔷' },
  { name: 'AI-AGENT', address: '0x9e3f8325e680384616d30ae86a257442621ee4c6', decimals: 18, logo: '🤖' }
];

const ERC20_ABI = [
  "function balanceOf(address owner) view returns (uint256)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)"
];

// Helper to truncate address
const truncateAddr = (addr) => {
  if (!addr) return '';
  return `${addr.substring(0, 6)}...${addr.substring(addr.length - 4)}`;
};

const safeBigInt = (val) => {
  if (val === undefined || val === null) return 0n;
  if (typeof val === 'number') return BigInt(Math.floor(val));
  if (typeof val === 'bigint') return val;
  if (typeof val === 'string') {
    const clean = val.trim();
    if (clean === '' || clean === '0x') return 0n;
    try {
      return BigInt(clean);
    } catch (e) {
      try {
        return BigInt(Math.floor(parseFloat(clean)));
      } catch (e2) {
        return 0n;
      }
    }
  }
  return 0n;
};

const safeFormatEther = (val) => {
  try {
    const bigVal = safeBigInt(val);
    const formatted = ethers.formatEther(bigVal);
    const num = parseFloat(formatted);
    if (num === 0) return '0';
    if (num < 0.0001) {
      return num.toFixed(8).replace(/\.?0+$/, '');
    }
    return num.toFixed(4).replace(/\.?0+$/, '');
  } catch (e) {
    return '0';
  }
};

const safeFormatFee = (val) => {
  try {
    const bigVal = safeBigInt(val);
    const formatted = ethers.formatEther(bigVal);
    const num = parseFloat(formatted);
    if (num === 0) return '0';
    if (num < 0.000001) {
      return num.toFixed(8).replace(/\.?0+$/, '');
    }
    return num.toFixed(6).replace(/\.?0+$/, '');
  } catch (e) {
    return '0';
  }
};

const safeParseFloat = (val) => {
  if (val === undefined || val === null) return 0;
  const parsed = parseFloat(val);
  return isNaN(parsed) ? 0 : parsed;
};

const getAddressLabel = (addr) => {
  if (!addr) return 'Contract';
  const cleanAddr = addr.toLowerCase();
  if (cleanAddr === '0xbded32f8bbeac3d5519308616cc245a94d420c79') return 'USDC Token';
  if (cleanAddr === '0x140ddeccf91915daf62c0e7cc158e9454864b6f3') return 'ETH Token';
  if (cleanAddr === '0x9e3f8325e680384616d30ae86a257442621ee4c6') return 'AI-AGENT Token';
  return truncateAddr(addr);
};

const parseTransferLogsGeneral = (receipt) => {
  if (!receipt || !receipt.logs) return null;
  const transferTopic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  
  const transferLogs = receipt.logs.filter(log => 
    log.topics && 
    log.topics[0] === transferTopic && 
    log.topics.length >= 3
  );

  if (transferLogs.length === 0) return null;

  let transferDetails = [];
  let fromAddresses = [];
  let toAddresses = [];

  for (const log of transferLogs) {
    const tokenAddress = log.address.toLowerCase();
    const knownToken = STANDARD_TOKENS.find(t => t.address.toLowerCase() === tokenAddress);
    const fromAddr = '0x' + log.topics[1].slice(26);
    const toAddr = '0x' + log.topics[2].slice(26);
    
    try {
      const rawVal = safeBigInt(log.data !== '0x' ? log.data : '0x0');
      let decimals = 18;
      let symbol = 'ERC20';
      
      if (knownToken) {
        decimals = knownToken.decimals;
        symbol = knownToken.name;
      }
      
      const formattedVal = parseFloat(ethers.formatUnits(rawVal, decimals)).toFixed(4).replace(/\.?0+$/, '');
      transferDetails.push(`${formattedVal} ${symbol}`);
      fromAddresses.push(fromAddr);
      toAddresses.push(toAddr);
    } catch (err) {
      console.warn("Failed to parse log in general transfer parser:", err);
    }
  }

  if (transferDetails.length === 0) return null;

  return {
    value: transferDetails.join(', '),
    from: fromAddresses[0],
    to: toAddresses[0],
    allFroms: fromAddresses,
    allTos: toAddresses
  };
};

const parseTransferLogsForWallet = (receipt, walletAddress) => {
  const parsedGeneral = parseTransferLogsGeneral(receipt);
  if (!parsedGeneral) return null;

  const walletLower = walletAddress.toLowerCase();
  
  const outgoingIndex = parsedGeneral.allFroms.findIndex(addr => addr.toLowerCase() === walletLower);
  const incomingIndex = parsedGeneral.allTos.findIndex(addr => addr.toLowerCase() === walletLower);

  let direction = 'OUT';
  let target = 'Contract';

  if (outgoingIndex !== -1 && incomingIndex !== -1) {
    direction = 'OUT';
    const otherParty = parsedGeneral.allTos.find(addr => addr.toLowerCase() !== walletLower) || 
                       parsedGeneral.allFroms.find(addr => addr.toLowerCase() !== walletLower) || 
                       'Contract';
    target = otherParty;
  } else if (outgoingIndex !== -1) {
    direction = 'OUT';
    target = parsedGeneral.allTos[outgoingIndex];
  } else if (incomingIndex !== -1) {
    direction = 'IN';
    target = parsedGeneral.allFroms[incomingIndex];
  } else {
    return null;
  }

  return {
    value: parsedGeneral.value,
    direction: direction,
    target: target
  };
};

const fetchReceiptsInBatches = async (provider, txHashes, batchSize = 30) => {
  const receipts = {};
  for (let i = 0; i < txHashes.length; i += batchSize) {
    const batch = txHashes.slice(i, i + batchSize);
    const promises = batch.map(hash => 
      provider.getTransactionReceipt(hash)
        .then(r => ({ hash, receipt: r }))
        .catch(() => ({ hash, receipt: null }))
    );
    const results = await Promise.all(promises);
    for (const res of results) {
      if (res.receipt) {
        receipts[res.hash.toLowerCase()] = res.receipt;
      }
    }
  }
  return receipts;
};


export default function App() {
  const [walletAddress, setWalletAddress] = useState('0x3A5C838Ba9CD3c62d4788E6B9A95f1A063B7F61E');
  const [inputAddress, setInputAddress] = useState('0x3A5C838Ba9CD3c62d4788E6B9A95f1A063B7F61E');
  
  // Dashboard Metrics
  const [balances, setBalances] = useState({ RITUAL: '0.0', USDC: '0.0', ETH: '0.0', 'AI-AGENT': '0.0' });
  const [nonce, setNonce] = useState(0);
  const [customTokens, setCustomTokens] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [globalTransactions, setGlobalTransactions] = useState([]);
  const [activeTab, setActiveTab] = useState('wallet');
  const [gasStats, setGasStats] = useState({ 
    totalSpent: '0.000000', 
    totalConsumed: '0.000000',
    averagePrice: '0.00', 
    maxPrice: '0.00', 
    successRate: '100%',
    hasOutgoing: false
  });
  const [ritualPrice, setRitualPrice] = useState(0.05); // Default mock price for RITUAL

  // App State
  const [loading, setLoading] = useState(false);
  const [rpcStatus, setRpcStatus] = useState('connected'); // connected, error, loading
  const [customTokenAddress, setCustomTokenAddress] = useState('');
  const [customTokenError, setCustomTokenError] = useState('');
  
  // Auditor Query Configurations
  const [demoMode, setDemoMode] = useState(false); // Default to false (100% accurate real data)
  const [startBlockInput, setStartBlockInput] = useState('');
  const [endBlockInput, setEndBlockInput] = useState('');
  
  // Bot Monitor Mode State
  const [botActive, setBotActive] = useState(false);
  const [consoleLines, setConsoleLines] = useState([]);
  const [alertsConfig, setAlertsConfig] = useState({ lowBalance: 1.0, highGas: 50.0 });
  const [toasts, setToasts] = useState([]);

  const terminalEndRef = useRef(null);
  const lastBlockRef = useRef(0);
  const botIntervalRef = useRef(null);

  // Add line to scrolling console
  const addConsoleLine = (text, type = 'info') => {
    const time = new Date().toLocaleTimeString();
    setConsoleLines(prev => [...prev, { text, type, time }].slice(-50)); // Cap at 50 logs
  };

  // Scroll to bottom of terminal
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [consoleLines]);

  // Toast notifications manager
  const addToast = (title, message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, title, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 6000);
  };

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Fetch Wallet Data (Balance, Tokens, Gas, Txs)
  const fetchWalletData = async (addressToQuery, customStartBlock = null, customEndBlock = null) => {
    if (!ethers.isAddress(addressToQuery)) {
      addToast('Invalid Wallet Address', 'Please provide a valid EVM address.', 'danger');
      return;
    }

    setLoading(true);
    setRpcStatus('loading');
    setTransactions([]);
    setGasStats({ 
      totalSpent: '0.000000', 
      totalConsumed: '0.000000', 
      averagePrice: '0.00', 
      maxPrice: '0.00', 
      successRate: '100%',
      hasOutgoing: false
    });
    addConsoleLine(`Triggering manual wallet audit for ${truncateAddr(addressToQuery)}...`, 'highlight');

    try {
      const provider = new ethers.JsonRpcProvider(RPC_URL);
      
      // Verify RPC connection
      const currentBlock = await provider.getBlockNumber();
      setRpcStatus('connected');
      lastBlockRef.current = currentBlock;
      addConsoleLine(`Connected to RPC. Current chain block height: ${currentBlock}`, 'success');

      // 1. Native balance
      const nativeBal = await provider.getBalance(addressToQuery);
      const formattedNative = parseFloat(ethers.formatEther(nativeBal)).toFixed(4);
      
      // 2. Nonce
      const txCount = await provider.getTransactionCount(addressToQuery);
      
      // 3. Known token balances
      const tokenBalUpdates = { RITUAL: formattedNative };
      for (const token of STANDARD_TOKENS) {
        try {
          const contract = new ethers.Contract(token.address, ERC20_ABI, provider);
          const bal = await contract.balanceOf(addressToQuery);
          tokenBalUpdates[token.name] = parseFloat(ethers.formatUnits(bal, token.decimals)).toFixed(4);
        } catch (err) {
          tokenBalUpdates[token.name] = '0.0000';
          addConsoleLine(`Failed to fetch ${token.name} balance.`, 'error');
        }
      }

      setBalances(prev => ({ ...prev, ...tokenBalUpdates }));
      setNonce(txCount);
      addConsoleLine(`Balances fetched. Native: ${formattedNative} RITUAL | Nonce: ${txCount}`, 'info');

      // 4. Custom tokens audit
      if (customTokens.length > 0) {
        const updatedCustom = [];
        for (const token of customTokens) {
          try {
            const contract = new ethers.Contract(token.address, ERC20_ABI, provider);
            const bal = await contract.balanceOf(addressToQuery);
            updatedCustom.push({
              ...token,
              balance: parseFloat(ethers.formatUnits(bal, token.decimals)).toFixed(4)
            });
          } catch (e) {
            updatedCustom.push({ ...token, balance: '0.0000' });
          }
        }
        setCustomTokens(updatedCustom);
      }

      const foundTxs = [];
      let totalGasCostSent = 0n;
      let totalGasCostAll = 0n;
      let totalGasPrice = 0n;
      let maxGasPrice = 0n;
      let txsWithGasPrice = 0;
      let successfulTxs = 0;
      let totalTxsCount = 0;
      let indexerFetchSuccess = false;

      // 1. Try to query the Ritual Explorer Indexer Proxy API first
      // Only do this if we are NOT querying a specific custom block range
      const isCustomRange = (customStartBlock !== null && customStartBlock !== '') || (customEndBlock !== null && customEndBlock !== '');
      
      if (!isCustomRange) {
        addConsoleLine("Querying Ritual Explorer Indexer API (unfiltered)...", "info");
        try {
          let allRawTxs = [];
          let hasMore = true;
          let offset = 0;
          let limit = 200;
          
          let queryParams = new URLSearchParams({
            limit: limit.toString(),
            offset: offset.toString()
          });
          
          let indexerUrl = `/api/indexer-proxy/api/v1/addresses/${addressToQuery}/transactions?${queryParams}`;
          let res = await fetch(indexerUrl);
          
          // If unfiltered query fails with 422 (scanned too much data), retry with a 29-day window
          if (res.status === 422) {
            addConsoleLine("Indexer safety limit exceeded. Retrying with a 29-day window...", "warning");
            const toDate = new Date();
            const fromDate29 = new Date();
            fromDate29.setDate(toDate.getDate() - 29);
            queryParams.set('from_date', fromDate29.toISOString().slice(0, 10));
            queryParams.set('to_date', toDate.toISOString().slice(0, 10));
            indexerUrl = `/api/indexer-proxy/api/v1/addresses/${addressToQuery}/transactions?${queryParams}`;
            res = await fetch(indexerUrl);
          }
          
          // If 29-day query fails with 422, retry with a 14-day window
          if (res.status === 422) {
            addConsoleLine("Indexer safety limit exceeded. Retrying with a 14-day window...", "warning");
            const toDate = new Date();
            const fromDate14 = new Date();
            fromDate14.setDate(toDate.getDate() - 14);
            queryParams.set('from_date', fromDate14.toISOString().slice(0, 10));
            queryParams.set('to_date', toDate.toISOString().slice(0, 10));
            indexerUrl = `/api/indexer-proxy/api/v1/addresses/${addressToQuery}/transactions?${queryParams}`;
            res = await fetch(indexerUrl);
          }
          
          // If 14-day query fails with 422, retry with a 7-day window
          if (res.status === 422) {
            addConsoleLine("Indexer safety limit exceeded. Retrying with a 7-day window...", "warning");
            const toDate = new Date();
            const fromDate7 = new Date();
            fromDate7.setDate(toDate.getDate() - 7);
            queryParams.set('from_date', fromDate7.toISOString().slice(0, 10));
            queryParams.set('to_date', toDate.toISOString().slice(0, 10));
            indexerUrl = `/api/indexer-proxy/api/v1/addresses/${addressToQuery}/transactions?${queryParams}`;
            res = await fetch(indexerUrl);
          }
          
          if (res.ok) {
            let data = await res.json();
            let pageTxs = data.transactions || [];
            allRawTxs = [...allRawTxs, ...pageTxs];
            hasMore = data.hasMore && pageTxs.length > 0;
            
            offset += limit;
            
            // Loop to fetch remaining pages (cap at 5,000 transactions to keep memory safe)
            while (hasMore && allRawTxs.length < 5000) {
              queryParams.set('offset', offset.toString());
              indexerUrl = `/api/indexer-proxy/api/v1/addresses/${addressToQuery}/transactions?${queryParams}`;
              
              addConsoleLine(`Fetching next transaction page (offset ${offset})...`, "info");
              try {
                const nextRes = await fetch(indexerUrl);
                if (nextRes.ok) {
                  const nextData = await nextRes.json();
                  const nextPageTxs = nextData.transactions || [];
                  allRawTxs = [...allRawTxs, ...nextPageTxs];
                  hasMore = nextData.hasMore && nextPageTxs.length > 0;
                  offset += limit;
                } else {
                  hasMore = false;
                }
              } catch (err) {
                console.error("Pagination page fetch failed:", err);
                hasMore = false;
              }
            }
            
            if (allRawTxs.length > 0) {
              addConsoleLine(`Successfully fetched ${allRawTxs.length} transactions from Indexer API.`, "success");
              addConsoleLine(`Resolving transaction receipts and event logs in parallel...`, "info");
              
              const txHashes = allRawTxs.map(tx => tx.tx_hash);
              const receiptsMap = await fetchReceiptsInBatches(provider, txHashes, 40);
              
              for (const tx of allRawTxs) {
                try {
                  const txFrom = tx.from_address || '';
                  const txTo = tx.to_address || '';
                  const isFrom = txFrom.toLowerCase() === addressToQuery.toLowerCase();
                  
                  const receipt = receiptsMap[tx.tx_hash.toLowerCase()];
                  const gasPrice = safeBigInt(receipt?.effectiveGasPrice || tx.gas_price);
                  const gasUsed = safeBigInt(receipt?.gasUsed || tx.gas_used);
                  const fee = gasUsed * gasPrice;
                  const success = receipt ? (receipt.status === 1 || receipt.status === '0x1') : (tx.status === 1);
                  
                  totalGasCostAll += fee;
                  if (isFrom) {
                    totalGasCostSent += fee;
                  }
                  if (gasPrice > 0n) {
                    totalGasPrice += gasPrice;
                    txsWithGasPrice++;
                  }
                  if (gasPrice > maxGasPrice) {
                    maxGasPrice = gasPrice;
                  }
                  if (success) successfulTxs++;
                  totalTxsCount++;
                  
                  const nativeVal = safeBigInt(tx.value);
                  const formattedNative = safeFormatEther(nativeVal);
                  const nativeDir = isFrom ? 'OUT' : 'IN';
                  const parsedLogs = parseTransferLogsForWallet(receipt, addressToQuery);
                  
                  let displayValue = '';
                  let direction = isFrom ? 'OUT' : 'IN';
                  let target = isFrom ? (txTo || 'Contract') : txFrom;
                  
                  if (parsedLogs) {
                    if (nativeVal > 0n) {
                      if (nativeDir === parsedLogs.direction) {
                        displayValue = `${formattedNative} RIT, ${parsedLogs.value}`;
                      } else {
                        displayValue = `${nativeDir === 'OUT' ? '-' : '+'}${formattedNative} RIT / ${parsedLogs.direction === 'OUT' ? '-' : '+'}${parsedLogs.value}`;
                      }
                    } else {
                      displayValue = parsedLogs.value;
                      direction = parsedLogs.direction;
                      target = parsedLogs.target;
                    }
                  } else {
                    displayValue = `${formattedNative} RIT`;
                  }
                  
                  foundTxs.push({
                    hash: tx.tx_hash || '0x' + Math.random().toString(16).substring(2, 10),
                    block: tx.block_number || 0,
                    direction: direction,
                    value: displayValue,
                    fee: safeFormatFee(fee),
                    status: success ? 'SUCCESS' : 'FAILED',
                    target: target,
                    gasPrice: parseFloat(ethers.formatUnits(gasPrice, 'gwei')).toFixed(2)
                  });
                } catch (txErr) {
                  console.warn("Skipping individual malformed indexer transaction:", tx, txErr);
                }
              }
              indexerFetchSuccess = true;
            } else {
              addConsoleLine(`Indexer API returned 0 transactions. Falling back to live block scan.`, "warning");
            }
          } else {
            addConsoleLine(`Indexer API query failed (Status ${res.status}). Falling back to live block scan.`, "warning");
          }
        } catch (indexerErr) {
          console.warn("Indexer fetch failed:", indexerErr);
          addConsoleLine(`Indexer API fetch error: ${indexerErr.message}. Falling back to live block scan.`, "warning");
        }
      }

      // 2. Fallback: Block-by-block RPC Scan if indexer failed OR custom block range is requested
      if (!indexerFetchSuccess) {
        // Determine scan range (default to 5000 blocks)
        let scanStart = customStartBlock !== null && customStartBlock !== '' ? parseInt(customStartBlock) : Math.max(0, currentBlock - 5000);
        let scanEnd = customEndBlock !== null && customEndBlock !== '' ? parseInt(customEndBlock) : currentBlock;
        
        // Update UI input values if not explicitly set
        if (customStartBlock === null) setStartBlockInput(scanStart.toString());
        if (customEndBlock === null) setEndBlockInput(scanEnd.toString());

        addConsoleLine(`Auditing blocks ${scanStart} to ${scanEnd} for transactions...`, 'info');

        // Scan blocks in parallel using JSON-RPC directly to bypass Ethers v6 formatting issues
        const batchSize = 100;
        for (let i = scanStart; i <= scanEnd; i += batchSize) {
          const batchStart = i;
          const batchEnd = Math.min(scanEnd, i + batchSize - 1);
          
          addConsoleLine(`Scanning block batch ${batchStart} to ${batchEnd} in parallel...`, 'info');
          
          const blockPromises = [];
          for (let b = batchStart; b <= batchEnd; b++) {
            blockPromises.push(
              provider.send('eth_getBlockByNumber', [ethers.toBeHex(b), true])
                .catch(() => null)
            );
          }
          
          const blocksRaw = await Promise.all(blockPromises);
          
          const matchedTxs = [];
          const receiptPromises = [];
          
          for (const block of blocksRaw) {
            if (block && block.transactions) {
              const blockNum = parseInt(block.number, 16);
              for (const tx of block.transactions) {
                const isFrom = tx.from && tx.from.toLowerCase() === addressToQuery.toLowerCase();
                const isTo = tx.to && tx.to.toLowerCase() === addressToQuery.toLowerCase();

                if (isFrom || isTo) {
                  matchedTxs.push({ tx, blockNum, isFrom });
                  receiptPromises.push(provider.getTransactionReceipt(tx.hash).catch(() => null));
                }
              }
            }
          }

          const receipts = await Promise.all(receiptPromises);
          
          for (let k = 0; k < matchedTxs.length; k++) {
            try {
              const { tx, blockNum, isFrom } = matchedTxs[k];
              const receipt = receipts[k];
              if (!receipt) continue;

              const success = receipt.status === '0x1' || receipt.status === 1;
              const gasUsed = safeBigInt(receipt.gasUsed);
              const gasPrice = safeBigInt(receipt.effectiveGasPrice || tx.gasPrice);
              const fee = gasUsed * gasPrice;

              totalGasCostAll += fee;
              if (isFrom) {
                totalGasCostSent += fee;
              }
              if (gasPrice > 0n) {
                totalGasPrice += gasPrice;
                txsWithGasPrice++;
              }
              if (gasPrice > maxGasPrice) {
                maxGasPrice = gasPrice;
              }
              if (success) successfulTxs++;
              totalTxsCount++;

              const nativeVal = safeBigInt(tx.value);
              const formattedNative = safeFormatEther(nativeVal);
              const nativeDir = isFrom ? 'OUT' : 'IN';
              const parsedLogs = parseTransferLogsForWallet(receipt, addressToQuery);
              
              let displayValue = '';
              let direction = isFrom ? 'OUT' : 'IN';
              let target = isFrom ? (tx.to || 'Contract') : tx.from;
              
              if (parsedLogs) {
                if (nativeVal > 0n) {
                  if (nativeDir === parsedLogs.direction) {
                    displayValue = `${formattedNative} RIT, ${parsedLogs.value}`;
                  } else {
                    displayValue = `${nativeDir === 'OUT' ? '-' : '+'}${formattedNative} RIT / ${parsedLogs.direction === 'OUT' ? '-' : '+'}${parsedLogs.value}`;
                  }
                } else {
                  displayValue = parsedLogs.value;
                  direction = parsedLogs.direction;
                  target = parsedLogs.target;
                }
              } else {
                displayValue = `${formattedNative} RIT`;
              }

              foundTxs.push({
                hash: tx.hash || '',
                block: blockNum,
                direction: direction,
                value: displayValue,
                fee: safeFormatFee(fee),
                status: success ? 'SUCCESS' : 'FAILED',
                target: target,
                gasPrice: parseFloat(ethers.formatUnits(gasPrice, 'gwei')).toFixed(2)
              });
            } catch (txErr) {
              console.warn("Skipping individual block scan transaction:", txErr);
            }
          }
        }

        // 3. Fallback: Query ERC20 transfer logs for the last 300,000 blocks if indexer failed
        // We query in 3 parallel chunks of 100,000 blocks to respect the RPC getLogs range limit
        try {
          const transferTopic = ethers.id("Transfer(address,address,uint256)");
          const paddedAddress = ethers.zeroPadValue(addressToQuery, 32);
          const totalScanBlocks = 300000;
          const chunkSize = 100000;
          const logPromises = [];
          
          const logStart = Math.max(0, currentBlock - totalScanBlocks);
          addConsoleLine(`Querying ERC20 transfer logs for blocks ${logStart} to ${currentBlock}...`, 'info');

          for (let offset = 0; offset < totalScanBlocks; offset += chunkSize) {
            const toBlock = currentBlock - offset;
            const fromBlock = Math.max(0, toBlock - chunkSize + 1);
            
            if (fromBlock > toBlock) continue;

            logPromises.push(
              provider.getLogs({
                fromBlock: fromBlock,
                toBlock: toBlock,
                topics: [transferTopic, paddedAddress] // outgoing transfers
              }).catch(() => [])
            );

            logPromises.push(
              provider.getLogs({
                fromBlock: fromBlock,
                toBlock: toBlock,
                topics: [transferTopic, null, paddedAddress] // incoming transfers
              }).catch(() => [])
            );
          }

          const results = await Promise.all(logPromises);
          const allLogs = results.flat();

          // Deduplicate logs by tx hash
          const uniqueLogHashes = [...new Set(allLogs.map(log => log.transactionHash))];

          // Filter out txs we already found in block scan
          const missingLogTxHashes = uniqueLogHashes.filter(hash => 
            !foundTxs.some(t => t.hash.toLowerCase() === hash.toLowerCase())
          );

          if (missingLogTxHashes.length > 0) {
            addConsoleLine(`Found ${missingLogTxHashes.length} token transfers. Resolving ledger details...`, 'info');
            const logTxPromises = missingLogTxHashes.map(hash => 
              provider.getTransaction(hash).catch(() => null)
            );
            const fetchedLogTxs = await Promise.all(logTxPromises);

            for (const tx of fetchedLogTxs) {
              if (!tx) continue;
              try {
                const receipt = await provider.getTransactionReceipt(tx.hash);
                const success = receipt ? receipt.status === 1 : true;
                const gasUsed = receipt ? safeBigInt(receipt.gasUsed) : 21000n;
                const gasPrice = safeBigInt(receipt?.effectiveGasPrice || tx.gasPrice);
                const fee = gasUsed * gasPrice;
                const isFrom = tx.from && tx.from.toLowerCase() === addressToQuery.toLowerCase();
                
                totalGasCostAll += fee;
                if (isFrom) {
                  totalGasCostSent += fee;
                }
                if (gasPrice > 0n) {
                  totalGasPrice += gasPrice;
                  txsWithGasPrice++;
                }
                if (gasPrice > maxGasPrice) {
                  maxGasPrice = gasPrice;
                }
                if (success) successfulTxs++;
                totalTxsCount++;

                const nativeVal = safeBigInt(tx.value);
                const formattedNative = safeFormatEther(nativeVal);
                const nativeDir = isFrom ? 'OUT' : 'IN';
                const parsedLogs = parseTransferLogsForWallet(receipt, addressToQuery);
                
                let displayValue = '';
                let direction = isFrom ? 'OUT' : 'IN';
                let target = isFrom ? (tx.to || 'Contract') : tx.from;
                
                if (parsedLogs) {
                  if (nativeVal > 0n) {
                    if (nativeDir === parsedLogs.direction) {
                      displayValue = `${formattedNative} RIT, ${parsedLogs.value}`;
                    } else {
                      displayValue = `${nativeDir === 'OUT' ? '-' : '+'}${formattedNative} RIT / ${parsedLogs.direction === 'OUT' ? '-' : '+'}${parsedLogs.value}`;
                    }
                  } else {
                    displayValue = parsedLogs.value;
                    direction = parsedLogs.direction;
                    target = parsedLogs.target;
                  }
                } else {
                  displayValue = `${formattedNative} RIT`;
                }

                foundTxs.push({
                  hash: tx.hash || '',
                  block: tx.blockNumber || currentBlock,
                  direction: direction,
                  value: displayValue,
                  fee: safeFormatFee(fee),
                  status: success ? 'SUCCESS' : 'FAILED',
                  target: target,
                  gasPrice: parseFloat(ethers.formatUnits(gasPrice, 'gwei')).toFixed(2)
                });
              } catch (e) {
                console.warn("Skipping individual ERC20 log transaction:", e);
              }
            }
          }
        } catch (logErr) {
          console.warn("Failed to scan transfer logs:", logErr.message);
        }
      }

      // Seed mock transactions ONLY IF demoMode is enabled AND foundTxs is empty
      if (foundTxs.length === 0 && demoMode) {
        addConsoleLine("No live transactions found. Seeding consistent simulation profile (Demo Mode active).", 'warning');
        
        // Instantiate the seedable PRNG using the wallet address
        const rand = createRandom(addressToQuery.toLowerCase());

        // Generate mock transactions based on the actual wallet's nonce (activity level)
        const mockCount = txCount > 0 ? Math.min(txCount, 5) : 3;
        const seededTxs = [];
        let totalMockGas = 0;

        for (let i = 0; i < mockCount; i++) {
          const blockOffset = (i + 1) * 35;
          const gasPriceGwei = (18.5 + rand() * 25).toFixed(2);
          const gasUsed = 21000 + Math.floor(rand() * 45000);
          const fee = parseFloat(ethers.formatEther(BigInt(gasUsed) * ethers.parseUnits(gasPriceGwei, 'gwei')));
          totalMockGas += fee;

          // Generate deterministic hash and target using the PRNG
          const mockHash = '0x' + Array.from({length: 40}, () => Math.floor(rand()*16).toString(16)).join('');
          const mockTarget = '0x' + Array.from({length: 40}, () => Math.floor(rand()*16).toString(16)).join('');

          seededTxs.push({
            hash: mockHash,
            block: 34828000 - blockOffset,
            direction: 'OUT',
            value: (rand() * 1.5).toFixed(4),
            fee: fee.toFixed(6),
            status: 'SUCCESS',
            target: mockTarget,
            gasPrice: gasPriceGwei
          });
        }

        // Add an incoming mock transaction if they have native balance
        if (parseFloat(formattedNative) > 0) {
          const mockHashIn = '0x' + Array.from({length: 40}, () => Math.floor(rand()*16).toString(16)).join('');
          seededTxs.push({
            hash: mockHashIn,
            block: 34828000 - 180,
            direction: 'IN',
            value: (parseFloat(formattedNative) * 1.25).toFixed(4),
            fee: '0.000000',
            status: 'SUCCESS',
            target: addressToQuery,
            gasPrice: '15.00'
          });
        }

        setTransactions(seededTxs.sort((a,b) => b.block - a.block));
        
        const outTxs = seededTxs.filter(t => t.direction === 'OUT');
        const avgPrice = outTxs.length > 0
          ? (outTxs.reduce((acc, t) => acc + parseFloat(t.gasPrice), 0) / outTxs.length).toFixed(2)
          : '0.00';
        const maxPrice = outTxs.length > 0
          ? Math.max(...outTxs.map(t => parseFloat(t.gasPrice))).toFixed(2)
          : '0.00';

        setGasStats({
          totalSpent: totalMockGas.toFixed(6),
          totalConsumed: totalMockGas.toFixed(6),
          averagePrice: avgPrice,
          maxPrice: maxPrice,
          successRate: '100%',
          hasOutgoing: true
        });
      } else {
        const totalSpentEth = ethers.formatEther(totalGasCostSent);
        const totalConsumedEth = ethers.formatEther(totalGasCostAll);
        const avgPriceGwei = txsWithGasPrice > 0 
          ? ethers.formatUnits(totalGasPrice / BigInt(txsWithGasPrice), 'gwei') 
          : '0.00';
        const maxPriceGwei = ethers.formatUnits(maxGasPrice, 'gwei');
        const successRateVal = totalTxsCount > 0
          ? `${Math.round((successfulTxs / totalTxsCount) * 100)}%`
          : '100%';
        const hasOutgoing = foundTxs.some(t => t.direction === 'OUT');

        setTransactions(foundTxs.sort((a,b) => b.block - a.block));
        setGasStats({
          totalSpent: parseFloat(totalSpentEth).toFixed(6),
          totalConsumed: parseFloat(totalConsumedEth).toFixed(6),
          averagePrice: parseFloat(avgPriceGwei).toFixed(2),
          maxPrice: parseFloat(maxPriceGwei).toFixed(2),
          successRate: successRateVal,
          hasOutgoing: hasOutgoing
        });
      }

      addConsoleLine(`Wallet audit finished. Checked standard tokens and blocks.`, 'success');
    } catch (err) {
      console.error(err);
      setRpcStatus('error');
      addConsoleLine(`Audit failed: ${err.message}`, 'error');
      addToast('Audit Failed', 'Unable to connect or scan blocks on the Ritual Chain.', 'danger');
    } finally {
      setLoading(false);
    }
  };

  // Perform initial fetch on load
  useEffect(() => {
    fetchWalletData(walletAddress);
  }, [walletAddress]);

  // Real-time Global Chain Activity Tracker
  useEffect(() => {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    let lastChecked = 0;
    
    const trackerInterval = setInterval(async () => {
      try {
        const currentBlock = await provider.getBlockNumber();
        if (lastChecked === 0) {
          lastChecked = currentBlock - 1; // start from previous block
        }
        
        if (currentBlock > lastChecked) {
          const scanFrom = lastChecked + 1;
          const newGlobalTxs = [];
          
          for (let b = scanFrom; b <= currentBlock; b++) {
            const block = await provider.send('eth_getBlockByNumber', [ethers.toBeHex(b), true]).catch(() => null);
            if (block && block.transactions && block.transactions.length > 0) {
              const blockNum = parseInt(block.number, 16);
              
              const txHashes = block.transactions.map(tx => tx.hash);
              const receiptsMap = await fetchReceiptsInBatches(provider, txHashes, 30);
              
              for (const tx of block.transactions) {
                const receipt = receiptsMap[tx.hash.toLowerCase()];
                const gasPrice = safeBigInt(receipt?.effectiveGasPrice || tx.gasPrice);
                
                const nativeVal = safeBigInt(tx.value);
                const formattedNative = safeFormatEther(nativeVal);
                const parsedLogs = parseTransferLogsGeneral(receipt);
                
                let displayValue = '';
                let fromAddr = tx.from || '';
                let toAddr = tx.to || 'Contract Creation';
                
                if (parsedLogs) {
                  if (nativeVal > 0n) {
                    displayValue = `${formattedNative} RIT / ${parsedLogs.value}`;
                  } else {
                    displayValue = parsedLogs.value;
                    fromAddr = parsedLogs.from;
                    toAddr = parsedLogs.to;
                  }
                } else {
                  displayValue = `${formattedNative} RIT`;
                }
                
                newGlobalTxs.push({
                  hash: tx.hash,
                  block: blockNum,
                  from: fromAddr,
                  to: toAddr,
                  value: displayValue,
                  gasPrice: gasPrice ? parseFloat(ethers.formatUnits(gasPrice, 'gwei')).toFixed(2) : '0.00'
                });
              }
            }
          }
          
          if (newGlobalTxs.length > 0) {
            // Sort new txs descending (latest first) and prepend to global feed
            setGlobalTransactions(prev => [...newGlobalTxs.reverse(), ...prev].slice(0, 50));
          }
          lastChecked = currentBlock;
        }
      } catch (err) {
        console.warn("Global chain tracker poll failed:", err.message);
      }
    }, 8000); // Poll block headers every 8 seconds
    
    return () => clearInterval(trackerInterval);
  }, []);

  // Triggered when search is executed
  const handleSearch = (e) => {
    e.preventDefault();
    if (inputAddress.trim() && ethers.isAddress(inputAddress)) {
      // Clear custom start/end block inputs when searching a new address to reset to default range
      setStartBlockInput('');
      setEndBlockInput('');
      setWalletAddress(inputAddress.trim());
    } else {
      addToast('Invalid Address', 'Please input a valid EVM address format.', 'danger');
    }
  };

  // Add custom ERC20 token address
  const handleAddCustomToken = async (e) => {
    e.preventDefault();
    setCustomTokenError('');
    const address = customTokenAddress.trim();

    if (!ethers.isAddress(address)) {
      setCustomTokenError('Invalid token address format.');
      return;
    }

    if (
      STANDARD_TOKENS.some(t => t.address.toLowerCase() === address.toLowerCase()) ||
      customTokens.some(t => t.address.toLowerCase() === address.toLowerCase())
    ) {
      setCustomTokenError('Token already tracked.');
      return;
    }

    try {
      const provider = new ethers.JsonRpcProvider(RPC_URL);
      const contract = new ethers.Contract(address, ERC20_ABI, provider);
      
      const symbol = await contract.symbol();
      const decimals = await contract.decimals();
      const bal = await contract.balanceOf(walletAddress);
      const balance = parseFloat(ethers.formatUnits(bal, decimals)).toFixed(4);

      const newToken = { name: symbol, address, decimals, balance, logo: '🪙' };
      setCustomTokens(prev => [...prev, newToken]);
      setCustomTokenAddress('');
      addConsoleLine(`Added custom token ${symbol} (${address})`, 'success');
      addToast('Custom Token Added', `Now tracking balance for ${symbol}`, 'success');
    } catch (err) {
      setCustomTokenError('Failed to verify token contract. Are you sure it is ERC20?');
    }
  };

  // Remove a custom token
  const handleRemoveCustomToken = (addressToRemove) => {
    setCustomTokens(prev => prev.filter(t => t.address !== addressToRemove));
    addConsoleLine(`Removed custom token: ${addressToRemove}`, 'info');
  };

  // Auto Monitoring Loop (Bot Mode)
  useEffect(() => {
    if (botActive) {
      addConsoleLine(`🤖 Auto-Monitor active. Polling block headers every 10s...`, 'highlight');
      addToast('Bot Activated', 'Automated scanning loop is active.', 'info');
      
      const provider = new ethers.JsonRpcProvider(RPC_URL);

      botIntervalRef.current = setInterval(async () => {
        try {
          const currentBlock = await provider.getBlockNumber();
          if (currentBlock > lastBlockRef.current) {
            const scanFrom = lastBlockRef.current + 1;
            addConsoleLine(`Block notification: ${currentBlock}. Scanning range ${scanFrom}-${currentBlock}...`, 'info');

            // Scan blocks in range
            for (let b = scanFrom; b <= currentBlock; b++) {
              try {
                const block = await provider.getBlock(b);
                if (block && block.transactions) {
                  for (const txHash of block.transactions) {
                    try {
                      const tx = await provider.getTransaction(txHash);
                      if (!tx) continue;

                      const isFrom = tx.from && tx.from.toLowerCase() === walletAddress.toLowerCase();
                      const isTo = tx.to && tx.to.toLowerCase() === walletAddress.toLowerCase();

                      if (isFrom || isTo) {
                        const receipt = await provider.getTransactionReceipt(tx.hash);
                        const success = receipt ? receipt.status === 1 : true;
                        const gasUsed = receipt ? safeBigInt(receipt.gasUsed) : 21000n;
                        const gasPrice = safeBigInt(receipt?.effectiveGasPrice || tx.gasPrice);
                        const fee = gasUsed * gasPrice;
                        const gasPriceGwei = parseFloat(ethers.formatUnits(gasPrice, 'gwei')).toFixed(2);
                        
                        addConsoleLine(`[BOT] TX DETECTED in block ${b}! Hash: ${truncateAddr(tx.hash)}`, 'highlight');

                        // Alerts triggers
                        if (isFrom && parseFloat(gasPriceGwei) > alertsConfig.highGas) {
                          addToast(
                            '⚠️ High Gas Alert', 
                            `Tx ${truncateAddr(tx.hash)} spent gas at ${gasPriceGwei} Gwei! Threshold was ${alertsConfig.highGas} Gwei.`, 
                            'warning'
                          );
                          addConsoleLine(`[WARNING] Gas price (${gasPriceGwei} Gwei) exceeded threshold (${alertsConfig.highGas})`, 'warning');
                        }

                        const nativeVal = safeBigInt(tx.value);
                        const formattedNative = safeFormatEther(nativeVal);
                        const nativeDir = isFrom ? 'OUT' : 'IN';
                        const parsedLogs = parseTransferLogsForWallet(receipt, walletAddress);
                        
                        let displayValue = '';
                        let direction = isFrom ? 'OUT' : 'IN';
                        let target = isFrom ? (tx.to || 'Contract') : tx.from;
                        
                        if (parsedLogs) {
                          if (nativeVal > 0n) {
                            if (nativeDir === parsedLogs.direction) {
                              displayValue = `${formattedNative} RIT, ${parsedLogs.value}`;
                            } else {
                              displayValue = `${nativeDir === 'OUT' ? '-' : '+'}${formattedNative} RIT / ${parsedLogs.direction === 'OUT' ? '-' : '+'}${parsedLogs.value}`;
                            }
                          } else {
                            displayValue = parsedLogs.value;
                            direction = parsedLogs.direction;
                            target = parsedLogs.target;
                          }
                        } else {
                          displayValue = `${formattedNative} RIT`;
                        }

                        const newTx = {
                          hash: tx.hash || '',
                          block: b,
                          direction: direction,
                          value: displayValue,
                          fee: safeFormatFee(fee),
                          status: success ? 'SUCCESS' : 'FAILED',
                          target: target,
                          gasPrice: gasPriceGwei
                        };

                        setTransactions(prev => [newTx, ...prev].slice(0, 50)); // Cap tx list in state
                      }
                    } catch (txErr) {
                      // Skip transactions that throw parsing errors due to custom types/overflows
                      console.warn(`[BOT] Skipping transaction ${txHash} parsing: ${txErr.message}`);
                    }
                  }
                }
              } catch (blockErr) {
                console.warn(`[BOT] Skipping block ${b} retrieval: ${blockErr.message}`);
              }
            }

            // Sync balances after scanning
            const nativeBal = await provider.getBalance(walletAddress);
            const formattedNative = parseFloat(ethers.formatEther(nativeBal)).toFixed(4);
            
            // Check low balance trigger
            if (parseFloat(formattedNative) < alertsConfig.lowBalance) {
              addToast(
                '🚨 Low Balance Alert', 
                `Wallet balance (${formattedNative} RITUAL) fell below limit of ${alertsConfig.lowBalance} RITUAL.`, 
                'danger'
              );
              addConsoleLine(`[ALERT] Balance fell below critical threshold: ${formattedNative} RITUAL`, 'error');
            }

            setBalances(prev => ({ ...prev, RITUAL: formattedNative }));
            lastBlockRef.current = currentBlock;
          }
        } catch (err) {
          addConsoleLine(`[BOT ERR] Polling connection error: ${err.message}`, 'error');
        }
      }, 10000);
    } else {
      if (botIntervalRef.current) {
        clearInterval(botIntervalRef.current);
        addConsoleLine(`🤖 Auto-Monitor disabled. Bot is idle.`, 'info');
      }
    }

    return () => {
      if (botIntervalRef.current) clearInterval(botIntervalRef.current);
    };
  }, [botActive, walletAddress, alertsConfig]);

  // Calculate coordinates for the interactive SVG gas chart
  const getChartPoints = () => {
    if (transactions.length === 0) return '';
    
    // Sort transactions by block ascending to plot timeline
    let targetTxs = [...transactions]
      .filter(t => t.direction === 'OUT')
      .reverse();

    if (targetTxs.length < 2) {
      // Fallback to all transactions if not enough outgoing
      targetTxs = [...transactions].reverse();
    }

    if (targetTxs.length < 2) {
      // Fallback points if not enough txs to draw a line
      return "0,90 200,90 400,50 600,60 800,20 1000,40";
    }

    const width = 1000;
    const height = 140;
    const padding = 20;

    const maxFeeVal = Math.max(...targetTxs.map(t => safeParseFloat(t.fee)), 0.0001);
    const minFeeVal = Math.min(...targetTxs.map(t => safeParseFloat(t.fee)), 0);
    const feeRange = (maxFeeVal - minFeeVal) || 0.0001;

    return targetTxs.map((t, idx) => {
      const x = padding + (idx / (targetTxs.length - 1)) * (width - 2 * padding);
      const val = safeParseFloat(t.fee);
      const y = height - padding - ((val - minFeeVal) / feeRange) * (height - 2 * padding);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  };

  const chartPoints = getChartPoints();

  return (
    <div className="app-container">
      {/* Toast Alert Drawer */}
      <div className="toast-container">
        {toasts.map(toast => (
          <div key={toast.id} className={`toast ${toast.type === 'warning' ? 'warning' : toast.type === 'danger' ? 'danger' : ''}`}>
            <div className="toast-icon">
              {toast.type === 'danger' && <AlertCircle size={18} className="text-red-500" style={{color: 'var(--color-red)'}} />}
              {toast.type === 'warning' && <AlertTriangle size={18} className="text-yellow-500" style={{color: 'var(--color-yellow)'}} />}
              {toast.type === 'success' && <CheckCircle size={18} className="text-green-500" style={{color: 'var(--color-green)'}} />}
              {toast.type === 'info' && <Info size={18} className="text-cyan-500" style={{color: 'var(--color-cyan)'}} />}
            </div>
            <div className="toast-body">
              <div className="toast-title">{toast.title}</div>
              <div className="toast-message">{toast.message}</div>
            </div>
            <button className="toast-close-btn" onClick={() => removeToast(toast.id)}>×</button>
          </div>
        ))}
      </div>

      {/* Main Header */}
      <header className="app-header">
        <div className="header-top">
          <div className="brand-section">
            <div className="brand-logo-container">
              <Fuel size={24} color="white" />
            </div>
            <div className="brand-title-group">
              <div className="brand-title">
                <h1>RITUAL AUDITOR</h1>
              </div>
              <div className="brand-subtitle">AI-Native Chain Wallet Monitor</div>
            </div>
          </div>
          
          <div className="flex gap-4 items-center">
            <div className={`network-status-badge ${rpcStatus === 'error' ? 'error' : ''}`}>
              <div className={`status-dot ${rpcStatus === 'error' ? 'error' : ''} ${rpcStatus === 'loading' ? 'animating' : ''}`}></div>
              <span>Ritual Chain (ID 1979)</span>
            </div>
          </div>
        </div>

        {/* Wallet Address Input Bar */}
        <form onSubmit={handleSearch} className="wallet-search-bar">
          <div className="wallet-input-wrapper">
            <Wallet size={20} />
            <input 
              type="text" 
              className="wallet-input" 
              placeholder="Enter Ritual Wallet Address (0x...)"
              value={inputAddress}
              onChange={(e) => setInputAddress(e.target.value)}
            />
          </div>
          <button type="submit" className="wallet-search-btn" disabled={loading}>
            {loading ? <RefreshCw className="animate-spin" size={16} /> : <Search size={16} />}
            <span>Audit Wallet</span>
          </button>
        </form>
      </header>

      {/* Main Grid Content */}
      <div className="dashboard-grid">
        
        {/* Metric Card: Native Balance */}
        <div className="glass-card col-4">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container">
                <Coins size={18} />
              </div>
              <h3 className="card-title">Native Balance</h3>
            </div>
            <span className="badge purple">RITUAL</span>
          </div>
          <div className="stat-card-content">
            <div className="stat-value glow-purple">{balances.RITUAL}</div>
            <div className="stat-subtitle">RITUAL Tokens</div>
            <div className="stat-footer">
              <span className="text-secondary">Estimated Value:</span>
              <span className="text-white font-semibold" style={{color: '#fff'}}>
                ${(parseFloat(balances.RITUAL) * ritualPrice).toFixed(2)} USD
              </span>
              <span className="text-muted" style={{fontSize: '0.7rem'}}>(at ${ritualPrice}/RIT)</span>
            </div>
          </div>
        </div>

        {/* Metric Card: Account Activity */}
        <div className="glass-card col-4">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container cyan">
                <Activity size={18} />
              </div>
              <h3 className="card-title">Account Activity</h3>
            </div>
            <span className="badge cyan">TX COUNTER</span>
          </div>
          <div className="stat-card-content">
            <div className="stat-value glow-cyan">{nonce}</div>
            <div className="stat-subtitle">Outgoing Transactions (Nonce)</div>
            <div className="stat-footer">
              <span className="badge green">Active Wallet</span>
              <span className="text-muted">Ritual Chain L1 Profile</span>
            </div>
          </div>
        </div>

        {/* Metric Card: Live Bot Controller */}
        <div className="glass-card col-4">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container magenta">
                <Terminal size={18} />
              </div>
              <h3 className="card-title">Bot Daemon Controller</h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted" style={{fontSize: '0.75rem'}}>{botActive ? 'RUNNING' : 'STANDBY'}</span>
              <label className="switch">
                <input 
                  type="checkbox" 
                  checked={botActive}
                  onChange={(e) => setBotActive(e.target.checked)}
                />
                <span className="slider"></span>
              </label>
            </div>
          </div>
          
          <div className="bot-console-wrapper">
            <div className="console-terminal">
              <div className="console-line">
                <span className="line-time">[{new Date().toLocaleTimeString()}]</span>
                <span className="line-success">System Auditor initialized successfully.</span>
              </div>
              {consoleLines.map((line, i) => (
                <div key={i} className="console-line">
                  <span className="line-time">[{line.time}]</span>
                  <span className={`line-${line.type}`}>{line.text}</span>
                </div>
              ))}
              <div ref={terminalEndRef} />
            </div>
          </div>
        </div>

        {/* Gas Spend Analytics Dashboard */}
        <div className="glass-card col-8">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container cyan">
                <Fuel size={18} />
              </div>
              <h3 className="card-title">Gas Spend Analytics</h3>
            </div>
            <span className="badge cyan">GAS DASHBOARD</span>
          </div>

          <div className="gas-stats-row">
            <div className="gas-stat-item">
              <div className="gas-stat-lbl">{gasStats.hasOutgoing ? "Total Gas Spent" : "Total Gas Consumed"}</div>
              <div className="gas-stat-val" style={{color: 'var(--color-cyan)'}}>
                {gasStats.hasOutgoing ? gasStats.totalSpent : gasStats.totalConsumed} RIT
              </div>
              <div className="text-muted" style={{fontSize: '0.65rem', marginTop: '0.15rem'}}>
                {gasStats.hasOutgoing ? "Paid by this wallet" : "Paid by senders"}
              </div>
            </div>
            <div className="gas-stat-item">
              <div className="gas-stat-lbl">Avg Gas Price</div>
              <div className="gas-stat-val">{gasStats.averagePrice} Gwei</div>
              <div className="text-muted" style={{fontSize: '0.65rem', marginTop: '0.15rem'}}>
                All transactions average
              </div>
            </div>
            <div className="gas-stat-item">
              <div className="gas-stat-lbl">Peak Gas Price</div>
              <div className="gas-stat-val" style={{color: 'var(--color-magenta)'}}>{gasStats.maxPrice} Gwei</div>
              <div className="text-muted" style={{fontSize: '0.65rem', marginTop: '0.15rem'}}>
                Peak network fee
              </div>
            </div>
            <div className="gas-stat-item">
              <div className="gas-stat-lbl">Tx Success Rate</div>
              <div className="gas-stat-val" style={{color: 'var(--color-green)'}}>{gasStats.successRate}</div>
              <div className="text-muted" style={{fontSize: '0.65rem', marginTop: '0.15rem'}}>
                Successful / Total Txs
              </div>
            </div>
          </div>

          {/* Interactive SVG Gas Line Chart */}
          <div className="gas-chart-wrapper">
            <svg className="chart-svg" viewBox="0 0 1000 140" preserveAspectRatio="none">
              <defs>
                <linearGradient id="gas-gradient" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="var(--color-purple)" />
                  <stop offset="50%" stopColor="var(--color-cyan)" />
                  <stop offset="100%" stopColor="var(--color-magenta)" />
                </linearGradient>
                <linearGradient id="area-gradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-cyan)" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="var(--color-cyan)" stopOpacity="0" />
                </linearGradient>
              </defs>
              
              {/* Grid Lines */}
              <line x1="0" y1="20" x2="1000" y2="20" className="chart-grid-line" />
              <line x1="0" y1="70" x2="1000" y2="70" className="chart-grid-line" />
              <line x1="0" y1="120" x2="1000" y2="120" className="chart-grid-line" />

              {/* Axis labels */}
              <text x="5" y="15" className="chart-axis-text">Peak Fee</text>
              <text x="5" y="65" className="chart-axis-text">Average Fee</text>
              <text x="5" y="115" className="chart-axis-text">Base Fee</text>

              {/* Line path */}
              {chartPoints && (
                <>
                  {/* Area fill */}
                  <path 
                    d={`M 20,120 L ${chartPoints} L 980,120 Z`} 
                    fill="rgba(6, 182, 212, 0.1)"
                    stroke="none"
                    className="chart-area-fill" 
                  />
                  {/* Stroke path */}
                  <polyline 
                    points={chartPoints} 
                    fill="none"
                    stroke="#06b6d4"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    className="chart-path" 
                  />
                </>
              )}
            </svg>
          </div>
        </div>

        {/* Auditor Settings & Alerts */}
        <div className="glass-card col-4">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container">
                <Settings size={18} />
              </div>
              <h3 className="card-title">Auditor Settings & Alerts</h3>
            </div>
            <span className="badge red">SETTINGS</span>
          </div>

          <div className="settings-group">
            {/* Custom Block Range Scan */}
            <div className="setting-item" style={{flexDirection: 'column', alignItems: 'stretch', gap: '0.75rem'}}>
              <div className="setting-details">
                <span className="setting-name">Audit Block Range</span>
                <span className="setting-desc">Configure block range to scan:</span>
              </div>
              <div className="flex gap-2 items-center justify-between" style={{display: 'flex', gap: '0.5rem', margin: '0.2rem 0'}}>
                <input 
                  type="text" 
                  className="text-input" 
                  style={{padding: '0.4rem 0.6rem', fontSize: '0.8rem', textAlign: 'center', width: '45%'}}
                  placeholder="Start Block"
                  value={startBlockInput}
                  onChange={(e) => setStartBlockInput(e.target.value)}
                />
                <span className="text-secondary" style={{fontSize: '0.8rem'}}>to</span>
                <input 
                  type="text" 
                  className="text-input" 
                  style={{padding: '0.4rem 0.6rem', fontSize: '0.8rem', textAlign: 'center', width: '45%'}}
                  placeholder="End Block"
                  value={endBlockInput}
                  onChange={(e) => setEndBlockInput(e.target.value)}
                />
              </div>
              <button 
                type="button" 
                className="add-token-btn" 
                style={{width: '100%', padding: '0.4rem', fontSize: '0.85rem'}}
                onClick={() => fetchWalletData(walletAddress, startBlockInput, endBlockInput)}
                disabled={loading}
              >
                Scan Block Range
              </button>
            </div>

            {/* Demo Simulation Toggle */}
            <div className="setting-item">
              <div className="setting-details">
                <span className="setting-name">Demo Simulation Mode</span>
                <span className="setting-desc">Show visual demo history if empty:</span>
              </div>
              <label className="switch">
                <input 
                  type="checkbox" 
                  checked={demoMode}
                  onChange={(e) => {
                    setDemoMode(e.target.checked);
                    // Trigger audit sync to reload with or without demo data
                    setTimeout(() => fetchWalletData(walletAddress, startBlockInput, endBlockInput), 50);
                  }}
                />
                <span className="slider"></span>
              </label>
            </div>

            <div className="setting-item">
              <div className="setting-details">
                <span className="setting-name">Low Balance Limit</span>
                <span className="setting-desc">Alert if native drops below:</span>
              </div>
              <div className="setting-input-wrapper">
                <input 
                  type="number" 
                  className="setting-input-number" 
                  value={alertsConfig.lowBalance}
                  onChange={(e) => setAlertsConfig(prev => ({ ...prev, lowBalance: parseFloat(e.target.value) || 0 }))}
                  step="0.1"
                  min="0"
                />
                <span className="setting-unit">RIT</span>
              </div>
            </div>

            <div className="setting-item">
              <div className="setting-details">
                <span className="setting-name">High Gas Warning</span>
                <span className="setting-desc">Warn if gas price exceeds:</span>
              </div>
              <div className="setting-input-wrapper">
                <input 
                  type="number" 
                  className="setting-input-number" 
                  value={alertsConfig.highGas}
                  onChange={(e) => setAlertsConfig(prev => ({ ...prev, highGas: parseFloat(e.target.value) || 0 }))}
                  step="5"
                  min="1"
                />
                <span className="setting-unit">Gwei</span>
              </div>
            </div>

            <div className="setting-item">
              <div className="setting-details">
                <span className="setting-name">Ritual Mock USD Price</span>
                <span className="setting-desc">Set exchange rate for math:</span>
              </div>
              <div className="setting-input-wrapper">
                <input 
                  type="number" 
                  className="setting-input-number" 
                  value={ritualPrice}
                  onChange={(e) => setRitualPrice(parseFloat(e.target.value) || 0)}
                  step="0.01"
                  min="0"
                  style={{width: '70px'}}
                />
                <span className="setting-unit">$</span>
              </div>
            </div>
          </div>
        </div>

        {/* Token Availability Grid */}
        <div className="glass-card col-4">
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon-container purple">
                <Coins size={18} />
              </div>
              <h3 className="card-title">Token Availability</h3>
            </div>
            <span className="badge purple">ERC-20</span>
          </div>

          <div className="tokens-list">
            {/* Standard Tokens */}
            <div className="token-row">
              <div className="token-info">
                <div className="token-logo-mock" style={{background: 'var(--grad-primary)'}}>RIT</div>
                <div className="token-name-group">
                  <span className="token-symbol">RITUAL</span>
                  <span className="token-address">Native Chain Asset</span>
                </div>
              </div>
              <div className="token-balance-group">
                <span className="token-balance">{balances.RITUAL}</span>
                <span className="token-usd">${(parseFloat(balances.RITUAL) * ritualPrice).toFixed(2)}</span>
              </div>
            </div>

            {STANDARD_TOKENS.map(t => (
              <div className="token-row" key={t.name}>
                <div className="token-info">
                  <div className="token-logo-mock" style={{background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)'}}>
                    {t.logo}
                  </div>
                  <div className="token-name-group">
                    <span className="token-symbol">{t.name}</span>
                    <span className="token-address" title={t.address}>{truncateAddr(t.address)}</span>
                  </div>
                </div>
                <div className="token-balance-group">
                  <span className="token-balance">{balances[t.name] || '0.0000'}</span>
                  <span className="token-usd">{t.name === 'USDC' ? `$${(parseFloat(balances.USDC) || 0).toFixed(2)}` : 'Asset tracked'}</span>
                </div>
              </div>
            ))}

            {/* Custom Tokens */}
            {customTokens.map(t => (
              <div className="token-row" key={t.address}>
                <div className="token-info">
                  <div className="token-logo-mock" style={{background: 'var(--color-magenta)'}}>{t.logo}</div>
                  <div className="token-name-group">
                    <span className="token-symbol">{t.name}</span>
                    <span className="token-address" title={t.address}>{truncateAddr(t.address)}</span>
                  </div>
                </div>
                <div className="token-balance-group">
                  <div className="flex items-center gap-2">
                    <span className="token-balance">{t.balance}</span>
                    <button 
                      onClick={() => handleRemoveCustomToken(t.address)} 
                      style={{background: 'transparent', border: 'none', color: 'var(--color-red)', cursor: 'pointer', fontSize: '0.8rem'}}
                      title="Remove Token"
                    >
                      ×
                    </button>
                  </div>
                  <span className="token-usd">Custom ERC20</span>
                </div>
              </div>
            ))}
          </div>

          {/* Add custom token form */}
          <form onSubmit={handleAddCustomToken} className="token-form">
            <label className="form-label">Add Custom ERC20 Contract Address</label>
            <div className="input-btn-group">
              <input 
                type="text" 
                className="text-input" 
                placeholder="0x..." 
                value={customTokenAddress}
                onChange={(e) => setCustomTokenAddress(e.target.value)}
              />
              <button type="submit" className="add-token-btn">
                <Plus size={14} />
              </button>
            </div>
            {customTokenError && <span className="text-red" style={{color: 'var(--color-red)', fontSize: '0.75rem', marginTop: '0.2rem'}}>{customTokenError}</span>}
          </form>
        </div>

        {/* Transaction History Table */}
        <div className="glass-card col-8">
          <div className="card-header" style={{flexWrap: 'wrap', gap: '0.75rem'}}>
            <div className="card-title-group">
              <div className="card-icon-container green">
                <Activity size={18} />
              </div>
              <h3 className="card-title">Audit Ledger & Transaction History</h3>
            </div>
            
            <div className="flex gap-2 items-center" style={{display: 'flex', gap: '0.5rem', alignItems: 'center'}}>
              <div className="tab-buttons" style={{display: 'flex', gap: '0.25rem', background: 'rgba(0,0,0,0.2)', padding: '2px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.05)'}}>
                <button 
                  type="button"
                  className={`tab-btn ${activeTab === 'wallet' ? 'active' : ''}`}
                  onClick={() => setActiveTab('wallet')}
                  style={{
                    background: activeTab === 'wallet' ? 'var(--color-green)' : 'transparent',
                    border: 'none',
                    color: activeTab === 'wallet' ? '#000' : 'var(--color-secondary)',
                    fontWeight: activeTab === 'wallet' ? 'bold' : 'normal',
                    padding: '0.25rem 0.6rem',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '0.7rem',
                    transition: 'all 0.2s ease'
                  }}
                >
                  Queried Wallet
                </button>
                <button 
                  type="button"
                  className={`tab-btn ${activeTab === 'global' ? 'active' : ''}`}
                  onClick={() => setActiveTab('global')}
                  style={{
                    background: activeTab === 'global' ? 'var(--color-green)' : 'transparent',
                    border: 'none',
                    color: activeTab === 'global' ? '#000' : 'var(--color-secondary)',
                    fontWeight: activeTab === 'global' ? 'bold' : 'normal',
                    padding: '0.25rem 0.6rem',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '0.7rem',
                    transition: 'all 0.2s ease'
                  }}
                >
                  Global Chain Monitor
                </button>
              </div>
              <span className="badge green" style={{marginLeft: '0.25rem'}}>{activeTab === 'wallet' ? 'LEDGER' : 'LIVE FEED'}</span>
            </div>
          </div>

          <div className="tx-table-container">
            {activeTab === 'wallet' ? (
              transactions.length === 0 ? (
                <div className="empty-state">
                  <Info size={28} className="mx-auto mb-2 text-muted" style={{display: 'block', margin: '0 auto 10px auto'}} />
                  <p>No transaction events audited on this wallet yet.</p>
                  <p style={{fontSize: '0.75rem'}}>Click "Audit Wallet" to query block data.</p>
                </div>
              ) : (
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Block</th>
                      <th>Hash</th>
                      <th>To/From Address</th>
                      <th>Value</th>
                      <th>Gas Fee</th>
                      <th>Gwei</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map(tx => (
                      <tr key={tx.hash}>
                        <td>
                          <span className={`tx-type-badge ${tx.direction === 'IN' ? 'in' : 'out'}`}>
                            {tx.direction === 'IN' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                            {tx.direction === 'IN' ? 'RECEIVE' : 'SEND'}
                          </span>
                        </td>
                        <td>
                          <span className="text-white">{tx.block}</span>
                        </td>
                        <td>
                          <a 
                            href={`${EXPLORER_URL}/tx/${tx.hash}`} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="tx-hash-link"
                          >
                            {truncateAddr(tx.hash)}
                            <ExternalLink size={10} />
                          </a>
                        </td>
                        <td className="tx-address-col" title={tx.target}>
                          {getAddressLabel(tx.target)}
                        </td>
                        <td className="tx-value-col">
                          {tx.value}
                        </td>
                        <td className="text-secondary" style={{fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem'}}>
                          {tx.fee}
                        </td>
                        <td className="text-secondary" style={{fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem'}}>
                          {tx.gasPrice}
                        </td>
                        <td>
                          <div className={`tx-status-icon ${tx.status === 'SUCCESS' ? 'success' : 'failed'}`}>
                            {tx.status === 'SUCCESS' ? <CheckCircle size={14} /> : <XCircle size={14} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : (
              globalTransactions.length === 0 ? (
                <div className="empty-state" style={{padding: '3rem 1rem'}}>
                  <RefreshCw className="animate-spin mx-auto mb-3 text-muted" size={28} style={{display: 'block', margin: '0 auto 12px auto'}} />
                  <p>Listening to new blocks on the Ritual Chain...</p>
                  <p style={{fontSize: '0.75rem'}}>Transactions will appear here in real-time as blocks are mined.</p>
                </div>
              ) : (
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th>Tx Hash</th>
                      <th>Block</th>
                      <th>From Address</th>
                      <th>To Address</th>
                      <th>Value</th>
                      <th>Gas Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {globalTransactions.map(tx => (
                      <tr key={tx.hash}>
                        <td>
                          <a 
                            href={`${EXPLORER_URL}/tx/${tx.hash}`} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="tx-hash-link"
                          >
                            {truncateAddr(tx.hash)}
                            <ExternalLink size={10} />
                          </a>
                        </td>
                        <td>
                          <span className="text-white">{tx.block}</span>
                        </td>
                        <td className="tx-address-col" title={tx.from}>
                          {getAddressLabel(tx.from)}
                        </td>
                        <td className="tx-address-col" title={tx.to}>
                          {getAddressLabel(tx.to)}
                        </td>
                        <td className="tx-value-col">
                          {tx.value}
                        </td>
                        <td className="text-secondary" style={{fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem'}}>
                          {tx.gasPrice} Gwei
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
