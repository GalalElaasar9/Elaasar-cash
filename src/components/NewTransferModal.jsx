import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  formatCurrency, 
  formatNumber,
  formatPhone, 
  calculateWalletStats, 
  getTodayString,
  getLocalDateString,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  resolveWalletCarrier,
  normalizeClientWalletType,
  getClientWalletTypeMeta,
  filterClientWalletsByServiceType,
  calculateMultiplierCommission,
  getShopWalletCostRate,
  calculateShopSaleProfit,
  matchesClientSearch,
  filterClientWalletsForQuery,
  INSTAPAY_SINGLE_TX_LIMIT,
  INSTAPAY_DAILY_TRANSFER_LIMIT,
  calculateInstapayServiceFee,
  calculateInstapayAccountStats
} from '../utils/formatters';
import { ClientCommissionControl, useClientCommission, calculateInstapayFee } from './CommissionControl';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { INSTANT_PROVIDERS, getInstantTypeLabel } from '../utils/instantBalance';
import NumericInput from './NumericInput';
import { 
  Send, 
  X, 
  AlertTriangle, 
  CheckCircle2, 
  DollarSign, 
  Phone, 
  User, 
  FileText, 
  Hash, 
  ArrowDownRight,
  Lock,
  Calendar,
  Store,
  Smartphone,
  Search,
  UserCheck,
  CreditCard,
  Zap,
  Coins,
  Banknote,
  Landmark,
  Wallet
} from 'lucide-react';

export default function NewTransferModal() {
  const { 
    clients, 
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    transactions, 
    activeModal, 
    setActiveModal, 
    modalData, 
    setModalData,
    addTransaction,
    addRecharge,
    transferFromInstapay,
    transferFromInstantBalance,
    showToast,
    askConfirm,
    hasPermission
  } = useCash();

  const canViewCostAndProfit = hasPermission
    ? (hasPermission('viewCostPrices') && hasPermission('viewProfits'))
    : true;

  const dialogRef = useRef(null);

  // Form states
  const [transferChannel, setTransferChannel] = useState('wallet'); // 'wallet' | 'instapay' | 'instant_balance'
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantBalanceAccountId, setSelectedInstantBalanceAccountId] = useState('');
  const [instantBalanceTarget, setInstantBalanceTarget] = useState('main'); // 'main' | 'card_air'
  const [targetRetailMachineId, setTargetRetailMachineId] = useState('');
  const [sourceType, setSourceType] = useState('shop'); // 'shop' | 'client'
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [sourceClientSearch, setSourceClientSearch] = useState('');
  const [amount, setAmount] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientMode, setRecipientMode] = useState('unregistered'); // 'unregistered' | 'client'
  const [recipientClientId, setRecipientClientId] = useState('');
  const [recipientWalletId, setRecipientWalletId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [recordClientRecharge, setRecordClientRecharge] = useState(true);
  const [paymentType, setPaymentType] = useState('immediate'); // 'immediate' | 'deferred'
  const [immediatePaymentMethod, setImmediatePaymentMethod] = useState('cash'); // 'cash' | 'vodafone_cash' | 'instapay' | 'bank' | 'fawry' | 'obay' | 'masary'
  const [immediateShopWalletId, setImmediateShopWalletId] = useState('');
  const [immediateInstapayId, setImmediateInstapayId] = useState('');
  const [immediateInstantAccountId, setImmediateInstantAccountId] = useState('');
  const [transactionCode, setTransactionCode] = useState('');
  const shopCommission = useClientCommission('none', '0.995');
  const [instapayCommMode, setInstapayCommMode] = useState('none'); // 'none' | 'add' (5..10 EGP / 1000)
  const [instapayCommRate, setInstapayCommRate] = useState('5');
  const [notes, setNotes] = useState('');
  const [customDate, setCustomDate] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const openSessionKeyRef = useRef(null);

  // Auto-generate transaction code on modal open and handle source line isolation
  useEffect(() => {
    if (activeModal !== 'transfer') {
      openSessionKeyRef.current = null;
      submitLockRef.current = false;
      return;
    }
    const nextSessionKey = `${modalData?.channel || ''}_${modalData?.instantProvider || ''}_${modalData?.instantBalanceAccountId || ''}_${modalData?.instapayAccountId || ''}_${modalData?.clientId || ''}_${modalData?.walletId || ''}_${modalData?.recipientClientId || ''}_${modalData?.recipientWalletId || ''}`;
    if (openSessionKeyRef.current === nextSessionKey) {
      return;
    }
    openSessionKeyRef.current = nextSessionKey;
    if (activeModal === 'transfer') {
      submitLockRef.current = false;
      // Check channel from modalData
      let resolvedInitInstAcc = null;
      if (modalData?.channel === 'instant_balance' || modalData?.instantBalanceAccountId || modalData?.instantProvider) {
        setTransferChannel('instant_balance');
        setTransactionCode(`INST-${Math.floor(100000 + Math.random() * 900000)}`);
        setInstantBalanceTarget(modalData?.instantBalanceTarget === 'card_air' ? 'card_air' : 'main');
        if (modalData?.instantBalanceAccountId) {
          resolvedInitInstAcc = instantBalanceAccounts.find((a) => a.id === modalData.instantBalanceAccountId) || null;
        } else if (modalData?.instantProvider) {
          resolvedInitInstAcc =
            instantBalanceAccounts.find((a) => a.provider === modalData.instantProvider && a.numberType === 'master') ||
            instantBalanceAccounts.find((a) => a.provider === modalData.instantProvider) ||
            null;
        } else if (instantBalanceAccounts.length > 0) {
          resolvedInitInstAcc = instantBalanceAccounts[0];
        }
        setSelectedInstantBalanceAccountId(resolvedInitInstAcc?.id || '');
      } else if (modalData?.channel === 'instapay' || modalData?.instapayAccountId) {
        setTransferChannel('instapay');
        setTransactionCode(`INSTA-${Math.floor(100000 + Math.random() * 900000)}`);
        if (modalData?.instapayAccountId) {
          setSelectedInstapayAccountId(modalData.instapayAccountId);
        } else if (instapayAccounts.length > 0) {
          const def = instapayAccounts.find(a => a.isDefault) || instapayAccounts[0];
          setSelectedInstapayAccountId(def.id);
        }
      } else {
        setTransferChannel('wallet');
        setTransactionCode(`VF-${Math.floor(100000 + Math.random() * 900000)}`);
        if (instapayAccounts.length > 0 && !selectedInstapayAccountId) {
          const def = instapayAccounts.find(a => a.isDefault) || instapayAccounts[0];
          setSelectedInstapayAccountId(def.id);
        }
        if (instantBalanceAccounts.length > 0 && !selectedInstantBalanceAccountId) {
          setSelectedInstantBalanceAccountId(instantBalanceAccounts[0].id);
        }
      }

      // Reset recipient selection
      const initInstAcc = resolvedInitInstAcc;
      const initProvider = modalData?.instantProvider || initInstAcc?.provider || null;
      const initIsFawry = Boolean(
        (modalData?.channel === 'instant_balance' || modalData?.instantBalanceAccountId || modalData?.instantProvider) &&
        initProvider === 'fawry'
      );
      const initRetailMachines = instantBalanceAccounts.filter(
        (a) => a.provider === 'fawry' && a.numberType === 'retail_machine' && a.id !== initInstAcc?.id
      );
      setTargetRetailMachineId(initRetailMachines[0]?.id || '');

      if (modalData?.recipientMode === 'client' && modalData?.recipientClientId) {
        const targetCli = clients.find((c) => c.id === modalData.recipientClientId) || null;
        const initExpectedType =
          (modalData?.channel === 'instapay' || modalData?.instapayAccountId)
            ? 'instapay'
            : (modalData?.channel === 'instant_balance' || modalData?.instantBalanceAccountId || modalData?.instantProvider)
            ? normalizeClientWalletType(initProvider || 'fawry')
            : 'vodafone_cash';
        const matchingList = filterClientWalletsByServiceType(targetCli?.wallets, initExpectedType);
        const targetW =
          (modalData?.recipientWalletId && matchingList.find((w) => w.id === modalData.recipientWalletId)) ||
          matchingList[0] ||
          null;
        setRecipientMode('client');
        setRecipientClientId(targetCli?.id || '');
        setRecipientWalletId(targetW?.id || '');
        setRecipientPhone(targetW?.phoneNumber || '');
      } else if (initIsFawry) {
        if (clients.length > 0) {
          const firstClient =
            clients.find((c) => filterClientWalletsByServiceType(c?.wallets, 'fawry').length > 0) ||
            clients[0];
          const firstFawryWallet = filterClientWalletsByServiceType(firstClient?.wallets, 'fawry')[0] || null;
          setRecipientMode('client');
          setRecipientClientId(firstClient.id);
          setRecipientWalletId(firstFawryWallet?.id || '');
          setRecipientPhone(firstFawryWallet?.phoneNumber || '');
        } else {
          setRecipientMode('retail_machine');
          setRecipientClientId('');
          setRecipientWalletId('');
          setRecipientPhone(initRetailMachines[0]?.phoneNumber || '');
        }
      } else {
        setRecipientMode('unregistered');
        setRecipientClientId('');
        setRecipientWalletId('');
        setRecipientPhone('');
      }
      setSourceClientSearch('');
      setClientSearch('');
      setRecordClientRecharge(true);
      setPaymentType('immediate');
      setImmediatePaymentMethod('cash');
      setImmediateShopWalletId(shopWallets?.[0]?.id || '');
      setImmediateInstapayId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setImmediateInstantAccountId('');
      shopCommission.reset('none', '0.995');
      setInstapayCommMode('none');
      setInstapayCommRate('5');

      const isShop = Boolean(modalData?.isShopWallet || modalData?.clientId === 'shop');
      if (isShop) {
        setSourceType('shop');
        setSelectedClientId('shop');
        if (modalData?.walletId) {
          setSelectedWalletId(modalData.walletId);
        } else if (shopWallets.length > 0) {
          setSelectedWalletId(shopWallets[0].id);
        } else {
          setSelectedWalletId('');
        }
      } else {
        setSourceType('client');
        if (modalData?.clientId && modalData.clientId !== 'shop') {
          setSelectedClientId(modalData.clientId);
          if (modalData?.walletId) {
            setSelectedWalletId(modalData.walletId);
          }
        } else if (clients.length > 0) {
          setSelectedClientId(clients[0].id);
          if (clients[0].wallets?.length > 0) {
            setSelectedWalletId(clients[0].wallets[0].id);
          }
        }
      }

      // Default date to now
      const now = new Date();
      const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setCustomDate(localIso);
    }
  }, [activeModal, modalData, clients, shopWallets, instapayAccounts, instantBalanceAccounts]);

  // When source type or selected client changes, auto-select first wallet if needed
  useEffect(() => {
    if (sourceType === 'shop') {
      if (!shopWallets.some(w => w.id === selectedWalletId)) {
        if (shopWallets.length > 0) {
          setSelectedWalletId(shopWallets[0].id);
        } else {
          setSelectedWalletId('');
        }
      }
    } else if (selectedClientId && selectedClientId !== 'shop') {
      const client = clients.find(c => c.id === selectedClientId);
      const wallets = client?.wallets || [];
      if (!wallets.some(w => w.id === selectedWalletId)) {
        if (wallets.length > 0) {
          setSelectedWalletId(wallets[0].id);
        } else {
          setSelectedWalletId('');
        }
      }
    }
  }, [sourceType, selectedClientId, clients, shopWallets, selectedWalletId]);

  const resetForm = () => {
    setAmount('');
    setRecipientPhone('');
    setRecipientMode('unregistered');
    setRecipientClientId('');
    setRecipientWalletId('');
    setTargetRetailMachineId('');
    setClientSearch('');
    setRecordClientRecharge(true);
    setPaymentType('immediate');
    setImmediatePaymentMethod('cash');
    setNotes('');
    shopCommission.reset('none', '0.995');
  };

  const handleClose = () => {
    setActiveModal(null);
  };

  const shouldRender = useDialogPresence(activeModal === 'transfer', dialogRef, {
    onRequestClose: handleClose,
    onExited: resetForm,
  });

  // Light dismiss on backdrop click adhering to modern-web-guidance
  const handleDialogClick = (e) => {
    if (e.target === dialogRef.current) {
      handleClose();
    }
  };

  const isShopMode = sourceType === 'shop';

  // Find currently selected wallet and client
  const currentWallet = useMemo(() => {
    if (isShopMode) {
      return (shopWallets || []).find(w => w.id === selectedWalletId);
    } else {
      const client = clients.find(c => c.id === selectedClientId);
      return client?.wallets?.find(w => w.id === selectedWalletId);
    }
  }, [isShopMode, shopWallets, clients, selectedWalletId, selectedClientId]);

  const currentClient = useMemo(() => {
    if (isShopMode) {
      return { id: 'shop', name: 'أرقام وخطوط المحل' };
    }
    return clients.find(c => c.id === selectedClientId);
  }, [isShopMode, clients, selectedClientId]);

  // Active source/recipient service type filtering:
  // Fawry -> only Fawry numbers, Masary -> only Masary numbers, OPay -> only OPay numbers,
  // InstaPay -> only InstaPay numbers, Wallet -> only Vodafone Cash numbers
  const scopedInstantProvider =
    transferChannel === 'instant_balance' && !selectedInstantBalanceAccountId && modalData?.instantProvider
      ? modalData.instantProvider
      : null;

  const selectedInstantBalanceAcc = useMemo(() => {
    if (selectedInstantBalanceAccountId) {
      return (
        instantBalanceAccounts.find((a) => a.id === selectedInstantBalanceAccountId) ||
        instantBalanceAccounts[0] ||
        null
      );
    }
    if (scopedInstantProvider) {
      return (
        instantBalanceAccounts.find((a) => a.provider === scopedInstantProvider && a.numberType === 'master') ||
        instantBalanceAccounts.find((a) => a.provider === scopedInstantProvider) ||
        null
      );
    }
    return instantBalanceAccounts[0] || null;
  }, [instantBalanceAccounts, selectedInstantBalanceAccountId, scopedInstantProvider]);

  const expectedRecipientWalletType = useMemo(() => {
    if (transferChannel === 'instapay') return 'instapay';
    if (transferChannel === 'instant_balance') {
      return normalizeClientWalletType(selectedInstantBalanceAcc?.provider || modalData?.instantProvider || 'fawry');
    }
    return 'vodafone_cash';
  }, [transferChannel, selectedInstantBalanceAcc?.provider, modalData?.instantProvider]);

  const expectedRecipientTypeMeta = useMemo(
    () => getClientWalletTypeMeta(expectedRecipientWalletType),
    [expectedRecipientWalletType]
  );

  // Recipient client & wallet lookups
  const selectedRecipientClient = useMemo(() => {
    if (recipientMode !== 'client' || !recipientClientId) return null;
    return clients.find(c => c.id === recipientClientId) || null;
  }, [recipientMode, recipientClientId, clients]);

  const channelMatchedRecipientWallets = useMemo(
    () => filterClientWalletsByServiceType(selectedRecipientClient?.wallets, expectedRecipientWalletType),
    [selectedRecipientClient, expectedRecipientWalletType]
  );

  const selectedRecipientWallet = useMemo(() => {
    if (!selectedRecipientClient) return null;
    return channelMatchedRecipientWallets.find(w => w.id === recipientWalletId) || null;
  }, [selectedRecipientClient, channelMatchedRecipientWallets, recipientWalletId]);

  const filteredRecipientClients = useMemo(() => {
    const matched = clients.filter(c => matchesClientSearch(c, clientSearch));
    return [...matched].sort((a, b) => {
      const aHas = filterClientWalletsByServiceType(a.wallets, expectedRecipientWalletType).length > 0 ? 1 : 0;
      const bHas = filterClientWalletsByServiceType(b.wallets, expectedRecipientWalletType).length > 0 ? 1 : 0;
      return bHas - aHas;
    });
  }, [clients, clientSearch, expectedRecipientWalletType]);

  const filteredSourceClients = useMemo(
    () => clients.filter(c => matchesClientSearch(c, sourceClientSearch)),
    [clients, sourceClientSearch]
  );

  const filteredSourceWallets = useMemo(
    () =>
      filterClientWalletsForQuery(
        currentClient,
        filterClientWalletsByServiceType(currentClient?.wallets, 'vodafone_cash'),
        sourceClientSearch
      ),
    [currentClient, sourceClientSearch]
  );

  const filteredRecipientWallets = useMemo(
    () => filterClientWalletsForQuery(selectedRecipientClient, channelMatchedRecipientWallets, clientSearch),
    [selectedRecipientClient, channelMatchedRecipientWallets, clientSearch]
  );

  useEffect(() => {
    if (isShopMode || filteredSourceClients.length === 0) return;
    if (!filteredSourceClients.some(c => c.id === selectedClientId)) {
      const next = filteredSourceClients[0];
      setSelectedClientId(next.id);
      const nextWallets = filterClientWalletsForQuery(
        next,
        filterClientWalletsByServiceType(next.wallets, 'vodafone_cash'),
        sourceClientSearch
      );
      setSelectedWalletId(nextWallets[0]?.id || '');
    }
  }, [isShopMode, filteredSourceClients, selectedClientId, sourceClientSearch]);

  useEffect(() => {
    if (isShopMode || filteredSourceWallets.length === 0) return;
    if (!filteredSourceWallets.some(w => w.id === selectedWalletId)) {
      setSelectedWalletId(filteredSourceWallets[0].id);
    }
  }, [isShopMode, filteredSourceWallets, selectedWalletId]);

  useEffect(() => {
    if (recipientMode !== 'client') return;
    if (filteredRecipientWallets.length === 0) {
      if (recipientWalletId) setRecipientWalletId('');
      if (recipientPhone) setRecipientPhone('');
      return;
    }
    if (!filteredRecipientWallets.some(w => w.id === recipientWalletId)) {
      const nextW = filteredRecipientWallets[0];
      setRecipientWalletId(nextW.id);
      setRecipientPhone(nextW.phoneNumber || '');
    }
  }, [recipientMode, filteredRecipientWallets, recipientWalletId, recipientPhone]);

  const handleSwitchToClientRecipient = (clientToSelect = null, walletToSelect = null) => {
    setRecipientMode('client');
    const targetClient =
      clientToSelect ||
      clients.find((c) => filterClientWalletsByServiceType(c?.wallets, expectedRecipientWalletType).length > 0) ||
      (clients.length > 0 ? clients[0] : null);
    if (targetClient) {
      setRecipientClientId(targetClient.id);
      const matchingWallets = filterClientWalletsByServiceType(targetClient.wallets, expectedRecipientWalletType);
      const targetWallet =
        walletToSelect && normalizeClientWalletType(walletToSelect.walletType) === expectedRecipientWalletType
          ? walletToSelect
          : (matchingWallets[0] || null);
      if (targetWallet) {
        setRecipientWalletId(targetWallet.id);
        setRecipientPhone(targetWallet.phoneNumber);
      } else {
        setRecipientWalletId('');
        setRecipientPhone('');
      }
    }
  };

  const handleSelectRecipientClient = (clientId) => {
    setRecipientClientId(clientId);
    const client = clients.find(c => c.id === clientId);
    const matchingWallets = filterClientWalletsByServiceType(client?.wallets, expectedRecipientWalletType);
    if (matchingWallets.length > 0) {
      setRecipientWalletId(matchingWallets[0].id);
      setRecipientPhone(matchingWallets[0].phoneNumber);
    } else {
      setRecipientWalletId('');
      setRecipientPhone('');
    }
  };

  const handleSelectRecipientWallet = (walletId) => {
    setRecipientWalletId(walletId);
    const wallet = selectedRecipientClient?.wallets?.find(w => w.id === walletId);
    if (wallet) {
      setRecipientPhone(wallet.phoneNumber);
    }
  };

  const walletStats = currentWallet ? calculateWalletStats({ ...currentWallet, isShopWallet: isShopMode }, transactions) : null;

  // Real-time limit & actual liquidity math
  const numAmount = Number(amount) || 0;
  const hasShopCommission = Boolean(transferChannel === 'wallet' && isShopMode && shopCommission.mode !== 'none');
  const shopCommCalc = hasShopCommission
    ? calculateMultiplierCommission(numAmount, shopCommission.mode, shopCommission.factor)
    : { finalAmount: numAmount, commissionAmount: 0, effectiveMode: 'none' };
  const effectiveShopTotal = hasShopCommission ? shopCommCalc.finalAmount : numAmount;
  const shopCostInfo = useMemo(
    () => (isShopMode && currentWallet ? getShopWalletCostRate(currentWallet) : { hasCostBasis: false, costRate: 1, costBalance: 0 }),
    [isShopMode, currentWallet]
  );
  const shopSaleAmountTotal = Number(effectiveShopTotal.toFixed(2));
  const shopSaleEval = useMemo(() => {
    if (transferChannel !== 'wallet' || !isShopMode || numAmount <= 0) return null;
    return calculateShopSaleProfit({
      faceAmount: numAmount,
      saleAmount: shopSaleAmountTotal,
      costRate: shopCostInfo.costRate
    });
  }, [transferChannel, isShopMode, numAmount, shopSaleAmountTotal, shopCostInfo.costRate]);
  const hasInstapaySaleCommission = Boolean(transferChannel === 'instapay' && instapayCommMode === 'add');
  const instapayCommRateNum = Number(instapayCommRate);
  const isInstapayCommRateInvalid = Boolean(
    hasInstapaySaleCommission &&
    (!Number.isFinite(instapayCommRateNum) || instapayCommRateNum < 5 || instapayCommRateNum > 10)
  );
  const instapaySaleCommCalc = hasInstapaySaleCommission
    ? calculateInstapayFee(numAmount, Math.max(0, instapayCommRateNum || 0))
    : { base: numAmount, rateNum: 0, feeAmount: 0, totalWithFee: numAmount };
  const effectiveInstapaySaleTotal = Number((hasInstapaySaleCommission ? instapaySaleCommCalc.totalWithFee : numAmount).toFixed(2));
  const instapaySaleFactor = hasInstapaySaleCommission && Number.isFinite(instapayCommRateNum)
    ? String(Number((1 + instapayCommRateNum / 1000).toFixed(6)))
    : null;
  const isFawryTransfer = Boolean(
    transferChannel === 'instant_balance' && selectedInstantBalanceAcc?.provider === 'fawry'
  );
  const fawryRetailMachines = useMemo(
    () =>
      (instantBalanceAccounts || []).filter(
        (a) => a.provider === 'fawry' && a.numberType === 'retail_machine' && a.id !== selectedInstantBalanceAcc?.id
      ),
    [instantBalanceAccounts, selectedInstantBalanceAcc?.id]
  );
  const selectedRetailMachineObj = useMemo(
    () => fawryRetailMachines.find((a) => a.id === targetRetailMachineId) || fawryRetailMachines[0] || null,
    [fawryRetailMachines, targetRetailMachineId]
  );

  // Enforce Fawry destination restriction (clients or retail machine ONLY) whenever Fawry is selected
  useEffect(() => {
    if (isFawryTransfer) {
      if (recipientMode === 'unregistered') {
        if (clients.length > 0) {
          const fc =
            clients.find((c) => filterClientWalletsByServiceType(c?.wallets, 'fawry').length > 0) ||
            clients[0];
          const fw = filterClientWalletsByServiceType(fc?.wallets, 'fawry')[0] || null;
          setRecipientMode('client');
          setRecipientClientId(fc.id);
          setRecipientWalletId(fw?.id || '');
          setRecipientPhone(fw?.phoneNumber || '');
        } else {
          setRecipientMode('retail_machine');
          setRecipientClientId('');
          setRecipientWalletId('');
          setRecipientPhone(selectedRetailMachineObj?.phoneNumber || '');
        }
      } else if (recipientMode === 'retail_machine') {
        setRecipientPhone(selectedRetailMachineObj?.phoneNumber || '');
      }
    } else if (recipientMode === 'retail_machine') {
      setRecipientMode('unregistered');
      setRecipientPhone('');
    }
  }, [isFawryTransfer, recipientMode, clients, selectedRetailMachineObj]);
  const resolvedInstantBalanceTarget =
    selectedInstantBalanceAcc?.provider === 'fawry' && instantBalanceTarget === 'card_air'
      ? 'card_air'
      : 'main';
  const instantBalanceAvail = resolvedInstantBalanceTarget === 'card_air'
    ? (Number(selectedInstantBalanceAcc?.cardAirBalance) || 0)
    : (Number(selectedInstantBalanceAcc?.balance) || 0);
  const isInstantBalanceEmpty = Boolean(transferChannel === 'instant_balance' && instantBalanceAvail <= 0);
  const isInstantBalanceOver = Boolean(transferChannel === 'instant_balance' && numAmount > instantBalanceAvail);
  const instantBalanceRemainingAfter = Number((instantBalanceAvail - numAmount).toFixed(2));
  const instantBalanceCostInfo = useMemo(() => {
    if (!selectedInstantBalanceAcc || resolvedInstantBalanceTarget === 'card_air') {
      return { hasCostBasis: false, costRate: 1, costBalance: 0 };
    }
    return getShopWalletCostRate(selectedInstantBalanceAcc);
  }, [selectedInstantBalanceAcc, resolvedInstantBalanceTarget]);
  const effectiveInstantSaleTotal = numAmount;
  const instantSaleEval = useMemo(() => {
    if (transferChannel !== 'instant_balance' || numAmount <= 0) return null;
    return calculateShopSaleProfit({
      faceAmount: numAmount,
      saleAmount: effectiveInstantSaleTotal,
      costRate: instantBalanceCostInfo.costRate
    });
  }, [transferChannel, numAmount, effectiveInstantSaleTotal, instantBalanceCostInfo.costRate]);

  const isImmediateVodafone = recordClientRecharge && paymentType === 'immediate' && immediatePaymentMethod === 'vodafone_cash';
  const immediateBaseForVodafone = transferChannel === 'instapay'
    ? effectiveInstapaySaleTotal
    : transferChannel === 'instant_balance'
    ? effectiveInstantSaleTotal
    : (transferChannel === 'wallet' && isShopMode)
    ? effectiveShopTotal
    : numAmount;
  const effectiveImmediateVodafonePaid = isImmediateVodafone
    ? Number((immediateBaseForVodafone * 0.99).toFixed(2))
    : immediateBaseForVodafone;
  const immediateVodafoneDiff = isImmediateVodafone
    ? Math.max(0, Number((immediateBaseForVodafone - effectiveImmediateVodafonePaid).toFixed(2)))
    : 0;
  const walletLiquidity = isShopMode ? Math.max(0, Number(currentWallet?.balance) || 0) : null;
  const liquidityAfter = isShopMode ? (walletLiquidity - numAmount) : 0;
  const isBalanceEmpty = Boolean(isShopMode && walletLiquidity <= 0);
  const isOverBalance = Boolean(isShopMode && numAmount > walletLiquidity);
  const currentRemaining = walletStats ? walletStats.remainingLimit : 0;
  const remainingAfter = currentRemaining - numAmount;
  const isOverLimit = numAmount > currentRemaining;
  const isLocked = walletStats ? walletStats.isLocked : false;
  const isDailyTransferExhausted = walletStats ? walletStats.isDailyTransferExhausted : false;
  const isOverDailyLimit = walletStats ? numAmount > walletStats.remainingDailyTransfer : false;
  const isBlocked = isBalanceEmpty || isOverBalance || isLocked || isDailyTransferExhausted || isOverDailyLimit || isOverLimit;

  // Check if receiving immediate Vodafone Cash payment into a shop wallet exceeds 200k (warning only, allowed)
  const immediateShopWalletObj = (recipientMode === 'client' && recordClientRecharge && paymentType === 'immediate' && immediatePaymentMethod === 'vodafone_cash' && immediateShopWalletId)
    ? shopWallets.find(w => w.id === immediateShopWalletId)
    : null;
  const immediateShopWalletStats = immediateShopWalletObj
    ? calculateWalletStats({ ...immediateShopWalletObj, isShopWallet: true }, transactions)
    : null;
  const isImmediateShopReceiveOver = Boolean(
    immediateShopWalletStats && numAmount > 0 && (numAmount > immediateShopWalletStats.remainingIncomingLimit || ((Number(immediateShopWalletObj?.balance) || 0) + numAmount) > (immediateShopWalletStats.monthlyReceiveLimit || 200000))
  );

  // InstaPay Account Math, Service Fee (1/1000 max 20) & Limits (70k/tx, 120k/day)
  const selectedInstapayAcc = useMemo(() => {
    return instapayAccounts.find(a => a.id === selectedInstapayAccountId) || (instapayAccounts.length > 0 ? instapayAccounts[0] : null);
  }, [instapayAccounts, selectedInstapayAccountId]);

  const instapayTargetDateKey = customDate ? getLocalDateString(customDate) : getTodayString();
  const instapayStats = useMemo(
    () => calculateInstapayAccountStats(selectedInstapayAcc, transactions, instapayTargetDateKey),
    [selectedInstapayAcc, transactions, instapayTargetDateKey]
  );
  const instapayBalance = Number(selectedInstapayAcc?.balance) || 0;
  const instapayServiceFee = transferChannel === 'instapay' ? calculateInstapayServiceFee(numAmount) : 0;
  const instapayTotalDebited = transferChannel === 'instapay'
    ? Number((numAmount + instapayServiceFee).toFixed(2))
    : 0;
  const isInstapayOverSingleLimit = transferChannel === 'instapay' && numAmount > INSTAPAY_SINGLE_TX_LIMIT;
  const isInstapayDailyExhausted = transferChannel === 'instapay' && instapayStats.isDailyTransferExhausted;
  const isInstapayOverDailyLimit = transferChannel === 'instapay' && numAmount > instapayStats.remainingDailyTransfer;
  const isInstapayOverBalance = transferChannel === 'instapay' && instapayTotalDebited > instapayBalance;
  const isInstapayBlocked =
    isInstapayOverSingleLimit ||
    isInstapayDailyExhausted ||
    isInstapayOverDailyLimit ||
    isInstapayOverBalance;
  const instapayRemainingAfter = Number((instapayBalance - instapayTotalDebited).toFixed(2));

  // Recipient phone validation
  const cleanRecipient = cleanEgyptianPhone(recipientPhone);
  const recipientCarrier = getEgyptianCarrier(cleanRecipient);
  const recipientPhoneError = cleanRecipient.length >= 3 ? getEgyptianPhoneError(cleanRecipient) : null;
  const isRecipientValid = isValidEgyptianPhone(cleanRecipient);

  // Smart match: if user types a number in unregistered mode that belongs to a client
  const matchedClient = useMemo(() => {
    if (recipientMode !== 'unregistered' || !cleanRecipient || cleanRecipient.length < 11) return null;
    for (const c of clients) {
      const w = c.wallets?.find(w => cleanEgyptianPhone(w.phoneNumber) === cleanRecipient);
      if (w) {
        return { client: c, wallet: w };
      }
    }
    return null;
  }, [recipientMode, cleanRecipient, clients]);

  const isImmediateInstant = Boolean(
    recipientMode === 'client' &&
    recordClientRecharge &&
    paymentType === 'immediate' &&
    isInstantMethodKey(immediatePaymentMethod) &&
    (transferChannel === 'instapay' || transferChannel === 'instant_balance' || isShopMode)
  );
  const resolvedImmediateInstantAcc = isImmediateInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, immediatePaymentMethod).find(a => a.id === immediateInstantAccountId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, immediatePaymentMethod)[0] ||
       null)
    : null;
  const isMissingImmediateMaster = Boolean(isImmediateInstant && !resolvedImmediateInstantAcc);

  // Overall form validity check for submit button
  const isInstapayFormValid = Boolean(
    transferChannel === 'instapay' &&
    selectedInstapayAcc &&
    numAmount > 0 &&
    !isInstapayBlocked &&
    !isInstapayCommRateInvalid &&
    !isMissingImmediateMaster &&
    (
      (recipientMode === 'unregistered' && recipientPhone.trim().length > 0) ||
      (recipientMode === 'client' && recipientClientId)
    )
  );

  const isInstantBalanceFormValid = Boolean(
    transferChannel === 'instant_balance' &&
    selectedInstantBalanceAcc &&
    numAmount > 0 &&
    !isInstantBalanceEmpty &&
    !isInstantBalanceOver &&
    !isMissingImmediateMaster &&
    (
      isFawryTransfer
        ? (
            (recipientMode === 'client' && recipientClientId) ||
            (recipientMode === 'retail_machine' && selectedRetailMachineObj)
          )
        : (
            (recipientMode === 'unregistered' && recipientPhone.trim().length > 0) ||
            (recipientMode === 'client' && recipientClientId)
          )
    )
  );

  const isFormValid = transferChannel === 'instapay'
    ? isInstapayFormValid
    : transferChannel === 'instant_balance'
    ? isInstantBalanceFormValid
    : Boolean(
        selectedWalletId &&
        numAmount > 0 &&
        !isBlocked &&
        !isMissingImmediateMaster &&
        cleanRecipient &&
        isRecipientValid &&
        (recipientMode === 'unregistered' || (recipientClientId && recipientWalletId))
      );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (activeModal !== 'transfer' || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {

    // 1. Handle InstaPay Transfer Channel
    if (transferChannel === 'instapay') {
      if (!selectedInstapayAcc) {
        showToast('يرجى اختيار حساب إنستاباي المحول منه', 'error');
        return;
      }

      if (numAmount <= 0) {
        showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من 0', 'error');
        return;
      }

      if (isInstapayOverSingleLimit) {
        showToast(`الحد الأقصى للتحويل في العملية الواحدة عبر إنستاباي هو ${formatCurrency(INSTAPAY_SINGLE_TX_LIMIT)}!`, 'error');
        return;
      }

      if (isInstapayDailyExhausted) {
        showToast(`تم بلوغ الحد الأقصى للتحويل اليومي من حساب (${selectedInstapayAcc.accountName}) (${formatCurrency(INSTAPAY_DAILY_TRANSFER_LIMIT)} في اليوم).`, 'error');
        return;
      }

      if (isInstapayOverDailyLimit) {
        showToast(`عفواً، المبلغ يتجاوز المتبقي من الحد اليومي لحساب (${selectedInstapayAcc.accountName}) (${formatCurrency(instapayStats.remainingDailyTransfer)} من أصل ${formatCurrency(INSTAPAY_DAILY_TRANSFER_LIMIT)})`, 'error');
        return;
      }

      if (isInstapayOverBalance) {
        showToast(`الرصيد المتاح في حساب (${selectedInstapayAcc.accountName}) هو (${formatCurrency(instapayBalance)}) ولا يكفي لتحويل (${formatCurrency(numAmount)}) + رسوم خدمة (${formatCurrency(instapayServiceFee)}) = (${formatCurrency(instapayTotalDebited)})!`, 'error');
        return;
      }

      if (isInstapayCommRateInvalid) {
        showToast('عمولة التحويل في إنستاباي يجب أن تكون من 5 إلى 10 ج.م لكل 1,000 ج.م', 'error');
        return;
      }

      if (recipientMode === 'client' && !recipientClientId) {
        showToast('يرجى اختيار العميل المستلم', 'error');
        return;
      }

      if (recipientMode === 'unregistered' && !recipientPhone.trim()) {
        showToast('يرجى إدخال رقم أو عنوان IPA للمحول إليه (المستلم)', 'error');
        return;
      }

      setIsSubmitting(true);
      try {
        const isTransferToClient = recipientMode === 'client' && selectedRecipientClient;
        const targetRecipient = recipientPhone.trim() || (isTransferToClient ? (selectedRecipientWallet?.phoneNumber || selectedRecipientClient.name) : '');

        const res = transferFromInstapay({
          instapayAccountId: selectedInstapayAcc.id,
          amount: numAmount,
          recipient: targetRecipient,
          recipientClientId: isTransferToClient ? selectedRecipientClient.id : null,
          recipientClientName: isTransferToClient ? selectedRecipientClient.name : null,
          recipientWalletId: isTransferToClient ? selectedRecipientWallet?.id : null,
          recordClientRecharge: isTransferToClient && recordClientRecharge,
          commissionMode: hasInstapaySaleCommission ? 'add' : 'none',
          commissionFactor: instapaySaleFactor,
          commissionAmount: hasInstapaySaleCommission ? instapaySaleCommCalc.feeAmount : 0,
          amountAfterCommission: effectiveInstapaySaleTotal,
          paymentType,
          immediatePaymentMethod: immediatePaymentMethod === 'instapay' ? 'cash' : immediatePaymentMethod,
          immediateRawPaidAmount: effectiveInstapaySaleTotal,
          immediatePaidAmount: isImmediateVodafone ? effectiveImmediateVodafonePaid : effectiveInstapaySaleTotal,
          immediateShopWalletId: immediatePaymentMethod === 'vodafone_cash' ? immediateShopWalletId : null,
          immediateInstapayAccountId: null,
          immediateInstantBalanceAccountId: isImmediateInstant ? (resolvedImmediateInstantAcc?.id || null) : null,
          transactionCode,
          notes: notes.trim(),
          date: customDate ? new Date(customDate).toISOString() : new Date().toISOString()
        });

        if (res) {
          didComplete = true;
          showToast(`تم تحويل ${formatCurrency(numAmount)} بنجاح وخصمها من حساب إنستاباي (${selectedInstapayAcc.accountName})!`, 'success');
          handleClose();
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 1B. Handle Instant Balance (Fawry / Opay / Masary) Transfer Channel
    if (transferChannel === 'instant_balance') {
      if (!selectedInstantBalanceAcc) {
        showToast('يرجى اختيار خط فوري / أوباي / مصاري المحول منه', 'error');
        return;
      }
      if (numAmount <= 0) {
        showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من 0', 'error');
        return;
      }
      if (isInstantBalanceEmpty || isInstantBalanceOver) {
        showToast(`الرصيد المتاح لا يكفي لتحويل ${formatCurrency(numAmount)}!`, 'error');
        return;
      }
      if (isFawryTransfer && recipientMode === 'retail_machine' && !selectedRetailMachineObj) {
        showToast('يرجى اختيار مكنة التجزئة المستلمة أولاً أو إضافة مكنة تجزئة لفوري', 'error');
        return;
      }
      if (recipientMode === 'client' && !recipientClientId) {
        showToast('يرجى اختيار العميل المستلم', 'error');
        return;
      }
      if (recipientMode === 'unregistered' && !recipientPhone.trim()) {
        showToast('يرجى إدخال رقم أو كود المستلم', 'error');
        return;
      }
      if (recipientMode !== 'retail_machine' && instantSaleEval?.isLoss) {
        const confirmedLoss = await askConfirm({
          title: '⚠️ تحذير خسارة في بيع الرصيد!',
          message: `سعر البيع (${formatCurrency(instantSaleEval.saleAmount)}) أقل من تكلفة شراء الرصيد عليك (${formatCurrency(instantSaleEval.costBasis)})!`,
          details: `ستحقق هذه العملية خسارة قدرها ${formatCurrency(Math.abs(instantSaleEval.profit))}. هل تريد المتابعة وإتمام التحويل؟`,
          type: 'danger',
          confirmText: 'نعم، إتمام رغم الخسارة',
          cancelText: 'تراجع وتعديل السعر'
        });
        if (!confirmedLoss) return;
      }

      setIsSubmitting(true);
      try {
        const isRetailTarget = Boolean(isFawryTransfer && recipientMode === 'retail_machine' && selectedRetailMachineObj);
        const isTransferToClient = !isRetailTarget && recipientMode === 'client' && selectedRecipientClient;
        const targetRecipient = isRetailTarget
          ? selectedRetailMachineObj.phoneNumber
          : (recipientPhone.trim() || (isTransferToClient ? (selectedRecipientWallet?.phoneNumber || selectedRecipientClient.name) : ''));
        const provLabel = INSTANT_PROVIDERS[selectedInstantBalanceAcc.provider]?.label || selectedInstantBalanceAcc.provider;

        const res = transferFromInstantBalance({
          instantBalanceAccountId: selectedInstantBalanceAcc.id,
          balanceTarget: resolvedInstantBalanceTarget,
          targetRetailMachineId: isRetailTarget ? selectedRetailMachineObj.id : null,
          amount: numAmount,
          recipient: targetRecipient,
          recipientClientId: isTransferToClient ? selectedRecipientClient.id : null,
          recipientClientName: isTransferToClient ? selectedRecipientClient.name : null,
          recipientWalletId: isTransferToClient ? selectedRecipientWallet?.id : null,
          recordClientRecharge: isTransferToClient && recordClientRecharge,
          commissionMode: 'none',
          commissionFactor: null,
          commissionAmount: 0,
          amountAfterCommission: numAmount,
          paymentType,
          immediatePaymentMethod,
          immediateRawPaidAmount: numAmount,
          immediatePaidAmount: isImmediateVodafone ? effectiveImmediateVodafonePaid : numAmount,
          immediateShopWalletId: immediatePaymentMethod === 'vodafone_cash' ? immediateShopWalletId : null,
          immediateInstapayAccountId: immediatePaymentMethod === 'instapay' ? immediateInstapayId : null,
          immediateInstantBalanceAccountId: isImmediateInstant ? (resolvedImmediateInstantAcc?.id || null) : null,
          transactionCode,
          notes: notes.trim(),
          date: customDate ? new Date(customDate).toISOString() : new Date().toISOString()
        });

        if (res) {
          didComplete = true;
          showToast(`تم تحويل ${formatCurrency(numAmount)} من ${provLabel} (${selectedInstantBalanceAcc.label?.trim() || selectedInstantBalanceAcc.phoneNumber}) بنجاح!`, 'success');
          handleClose();
        }
      } catch (err) {
        console.error('[NewTransferModal] instant_balance submit failed:', err);
        showToast('تعذر تنفيذ التحويلة — يرجى المحاولة مرة أخرى', 'error');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 2. Handle Mobile Wallet Transfer Channel
    if (!selectedWalletId) {
      showToast(isShopMode ? 'يرجى اختيار خط المحل المحول منه' : 'يرجى اختيار رقم المحفظة المحول منها', 'error');
      return;
    }

    if (numAmount <= 0) {
      showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من 0', 'error');
      return;
    }

    if (recipientMode === 'client' && (!recipientClientId || !recipientWalletId)) {
      showToast('يرجى اختيار العميل ورقم المحفظة المحول إليها', 'error');
      return;
    }

    if (!recipientPhone.trim()) {
      showToast('يرجى إدخال رقم المحول إليه (المستلم) - حقل مطلوب إجباري', 'error');
      return;
    }

    if (!isValidEgyptianPhone(cleanRecipient)) {
      showToast(
        getEgyptianPhoneError(cleanRecipient) || 'رقم المحول إليه غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً',
        'error'
      );
      return;
    }

    if (isShopMode && isBalanceEmpty) {
      showToast('رصيد السيولة الفعلي في هذا الخط (0 ج.م). الليميت مجرد حد أقصى وليس رصيداً فعلياً — يرجى تغذية الخط أولاً.', 'error');
      return;
    }

    if (isShopMode && isOverBalance) {
      showToast(`عفواً، المبلغ يتجاوز رصيد السيولة الفعلي المتاح في الخط (${formatCurrency(walletLiquidity)})!`, 'error');
      return;
    }

    if (isLocked) {
      showToast('هذا الرقم مقفول لتجاوز الحد الشهري (200,000 ج.م). لا يمكن إجراء تحويلات جديدة.', 'error');
      return;
    }

    if (isDailyTransferExhausted) {
      showToast('تم بلوغ الحد الأقصى للتحويل اليومي من هذا الرقم (60,000 ج.م في اليوم).', 'error');
      return;
    }

    if (isOverDailyLimit) {
      showToast(`عفواً، المبلغ يتجاوز المتبقي من الحد اليومي المسموح به لهذا الرقم (${formatCurrency(walletStats?.remainingDailyTransfer || 0)} من أصل 60,000 ج.م)`, 'error');
      return;
    }

    if (isOverLimit) {
      showToast(`عفواً، لا يمكن التحويل لأن المبلغ يتجاوز الليميت الشهري المتبقي (${formatCurrency(currentRemaining)})`, 'error');
      return;
    }

    if (isShopMode && shopSaleEval?.isLoss) {
      const confirmedLoss = await askConfirm({
        title: '⚠️ تحذير خسارة في بيع الرصيد!',
        message: `سعر البيع (${formatCurrency(shopSaleEval.saleAmount)}) أقل من تكلفة شراء هذا الرصيد عليك (${formatCurrency(shopSaleEval.costBasis)} بمعدل ×${Number(shopCostInfo.costRate.toFixed(4))})!`,
        details: `ستحقق هذه العملية خسارة قدرها ${formatCurrency(Math.abs(shopSaleEval.profit))}. هل تريد المتابعة وإتمام التحويل رغم الخسارة؟`,
        type: 'danger',
        confirmText: 'نعم، إتمام رغم الخسارة',
        cancelText: 'تراجع وتعديل السعر'
      });
      if (!confirmedLoss) return;
    }

    setIsSubmitting(true);
    try {
      const isTransferToClient = recipientMode === 'client' && selectedRecipientClient && selectedRecipientWallet;
      const commissionNotePart = hasShopCommission && shopCommCalc.commissionAmount > 0
        ? ` (${shopCommCalc.effectiveMode === 'add' ? 'إضافة عمولة' : 'خصم عمولة'} ${formatCurrency(shopCommCalc.commissionAmount)} = ${formatCurrency(effectiveShopTotal)})`
        : '';

      const tx = addTransaction({
        walletId: selectedWalletId,
        amount: numAmount,
        recipientPhone: cleanRecipient,
        recipientClientId: isTransferToClient ? selectedRecipientClient.id : null,
        recipientClientName: isTransferToClient ? selectedRecipientClient.name : null,
        recipientWalletId: isTransferToClient ? selectedRecipientWallet.id : null,
        transactionCode,
        fee: 0,
        commissionMode: hasShopCommission ? shopCommCalc.effectiveMode : 'none',
        commissionFactor: hasShopCommission ? shopCommission.factor : null,
        commissionAmount: hasShopCommission ? shopCommCalc.commissionAmount : 0,
        amountAfterCommission: hasShopCommission ? effectiveShopTotal : numAmount,
        ...(isShopMode && shopSaleEval
          ? {
              costBasis: shopSaleEval.costBasis,
              costRate: shopCostInfo.costRate,
              saleAmount: shopSaleEval.saleAmount,
              saleProfit: shopSaleEval.profit
            }
          : {}),
        notes: (notes ? `${notes}${commissionNotePart}` : (isTransferToClient ? `تحويل للعميل: ${selectedRecipientClient.name} (${selectedRecipientWallet.label || 'محفظة'})${commissionNotePart}` : commissionNotePart.trim())),
        date: customDate ? new Date(customDate).toISOString() : new Date().toISOString()
      });

      if (!tx) return;

      // If it's a shop line transferring to a registered client with recharge enabled:
      if (isShopMode && isTransferToClient && recordClientRecharge) {
        addRecharge({
          walletId: selectedRecipientWallet.id,
          amount: effectiveShopTotal,
          rawAmount: numAmount,
          hasPresetClientCommission: hasShopCommission,
          clientCommissionMode: hasShopCommission ? shopCommCalc.effectiveMode : 'none',
          clientCommissionFactor: hasShopCommission ? shopCommission.factor : null,
          clientCommissionAmt: hasShopCommission ? shopCommCalc.commissionAmount : 0,
          paymentType, // 'immediate' or 'deferred'
          paymentMethod: paymentType === 'immediate' ? immediatePaymentMethod : 'cash',
          rawPaidAmount: effectiveShopTotal,
          paidAmount: isImmediateVodafone ? effectiveImmediateVodafonePaid : effectiveShopTotal,
          shopWalletId: immediatePaymentMethod === 'vodafone_cash' ? immediateShopWalletId : null,
          instapayAccountId: immediatePaymentMethod === 'instapay' ? immediateInstapayId : null,
          instantBalanceAccountId: isImmediateInstant ? (resolvedImmediateInstantAcc?.id || null) : null,
          notes: `${paymentType === 'deferred' ? '(آجل) ' : ''}شحن محول من خط المحل (${currentWallet?.phoneNumber || 'خط المحل'}) - كود ${transactionCode || tx?.transactionCode || ''}`.trim(),
          date: customDate ? new Date(customDate).toISOString() : new Date().toISOString()
        });
      }

      didComplete = true;
      handleClose();
    } finally {
      setIsSubmitting(false);
    }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={handleDialogClick}
      aria-labelledby="transfer-modal-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-2xl lg:max-w-3xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      {/* Modal Header */}
      <div className={`p-5 sm:p-6 text-white flex items-center justify-between transition-colors ${
        transferChannel === 'instapay'
          ? 'bg-gradient-to-r from-blue-700 via-blue-700 to-blue-800'
          : 'bg-gradient-to-r from-red-600 to-rose-700'
      }`}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
            {transferChannel === 'instapay' ? (
              <Zap className="w-5 h-5 text-amber-300" />
            ) : transferChannel === 'instant_balance' ? (
              <Coins className="w-5 h-5 text-emerald-100" />
            ) : isShopMode ? (
              <Store className="w-5 h-5" />
            ) : (
              <Send className="w-5 h-5 rotate-180" />
            )}
          </div>
          <div>
            <h2 id="transfer-modal-title" className="text-lg sm:text-xl font-black">
              {transferChannel === 'instapay'
                ? 'تحويل مباشر من إنستاباي (InstaPay)'
                : transferChannel === 'instant_balance'
                ? 'تحويل من فوري / أوباي / مصاري'
                : isShopMode
                ? 'تحويل كاش من خطوط المحل'
                : 'تسجيل تحويل فودافون كاش جديد'}
            </h2>
            <p className="text-xs text-white/80 mt-0.5">
              {transferChannel === 'instapay'
                ? 'خصم فوري من رصيد حساب إنستاباي ومزامنة كشف حساب العميل ورأس المال'
                : transferChannel === 'instant_balance'
                ? 'خصم مباشر من رصيد خط فوري أو أوباي أو مصاري وتحديث كشف حساب العميل'
                : isShopMode
                ? 'خصم فوري ومباشر من خط المحل المحدد ومراقبة حد اليوم والشهر'
                : 'يتم خصم المبلغ مباشرة وتحديث المتبقي من الليميت فوراً'}
            </p>
          </div>
        </div>

        <button
          onClick={handleClose}
          type="button"
          className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Form Content */}
      <form noValidate onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        
        {/* Main Channel Selector: Mobile Wallets vs InstaPay vs Instant Balance */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-slate-100 dark:bg-slate-800/90 rounded-2xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setTransferChannel('wallet');
              if (transactionCode.startsWith('INSTA-') || transactionCode.startsWith('INST-')) {
                setTransactionCode(`VF-${Math.floor(100000 + Math.random() * 900000)}`);
              }
            }}
            className={`btn-interactive py-2.5 px-3 text-xs sm:text-sm font-black rounded-xl transition-all flex items-center justify-center gap-2 ${
              transferChannel === 'wallet'
                ? 'bg-red-600 text-white shadow-md shadow-red-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>فودافون كاش ({shopWallets.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTransferChannel('instapay');
              if (!selectedInstapayAccountId && instapayAccounts.length > 0) {
                const def = instapayAccounts.find(a => a.isDefault) || instapayAccounts[0];
                setSelectedInstapayAccountId(def.id);
              }
              if (immediatePaymentMethod === 'instapay') {
                setImmediatePaymentMethod('cash');
              }
              if (transactionCode.startsWith('VF-') || transactionCode.startsWith('INST-')) {
                setTransactionCode(`INSTA-${Math.floor(100000 + Math.random() * 900000)}`);
              }
            }}
            className={`btn-interactive py-2.5 px-3 text-xs sm:text-sm font-black rounded-xl transition-all flex items-center justify-center gap-2 ${
              transferChannel === 'instapay'
                ? 'bg-gradient-to-r from-blue-600 to-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-4 h-4 text-amber-300 shrink-0" />
            <span>إنستاباي ({instapayAccounts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTransferChannel('instant_balance');
              if (!selectedInstantBalanceAccountId && instantBalanceAccounts.length > 0) {
                setSelectedInstantBalanceAccountId(instantBalanceAccounts[0].id);
              }
              if (transactionCode.startsWith('VF-') || transactionCode.startsWith('INSTA-')) {
                setTransactionCode(`INST-${Math.floor(100000 + Math.random() * 900000)}`);
              }
            }}
            className={`btn-interactive py-2.5 px-3 text-xs sm:text-sm font-black rounded-xl transition-all flex items-center justify-center gap-2 ${
              transferChannel === 'instant_balance'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>فوري / أوباي / مصاري ({instantBalanceAccounts.length})</span>
          </button>
        </div>

        {/* CHANNEL SPECIFIC SOURCE SELECTOR & STATS */}
        {transferChannel === 'instapay' ? (
          <div className="space-y-3">
            {/* 1. Select InstaPay Account */}
            <div className="bg-blue-50/70 dark:bg-blue-950/30 p-3.5 rounded-2xl border border-blue-200/80 dark:border-blue-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>اختر حساب إنستاباي المحول منه:</span>
                  <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setActiveModal('addInstapayAccount')}
                  className="text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:underline flex items-center gap-1"
                >
                  <span>+ إضافة حساب جديد</span>
                </button>
              </div>

              {instapayAccounts.length === 0 ? (
                <div className="text-center py-4 text-xs font-bold text-amber-600 dark:text-amber-400">
                  لا توجد حسابات إنستاباي مسجلة حالياً. اضغط على "+ إضافة حساب جديد" لإضافة حساب.
                </div>
              ) : (
                <select
                  value={selectedInstapayAcc?.id || ''}
                  onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                  required
                >
                  {instapayAccounts.map(acc => {
                    const s = calculateInstapayAccountStats(acc, transactions, instapayTargetDateKey);
                    return (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountName} {acc.bankName ? `(${acc.bankName})` : ''} - {acc.handle || acc.phone || 'بدون معرف'} {acc.isDefault ? '[الافتراضي]' : ''} {s.isDailyTransferExhausted ? '[🔒 اكتمل حد اليوم 120 ألف]' : `(الرصيد: ${formatCurrency(acc.balance)} | متاح اليوم: ${formatCurrency(s.remainingDailyTransfer)})`}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            {/* Live Calculation Banner for InstaPay */}
            {selectedInstapayAcc && (
              <div className="bg-slate-50 dark:bg-slate-800/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-1">
                  <span>الرصيد اللحظي لـ ({selectedInstapayAcc.accountName}) وحدود إنستاباي:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    حد العملية: {formatCurrency(INSTAPAY_SINGLE_TX_LIMIT)} • اليومي: {formatCurrency(INSTAPAY_DAILY_TRANSFER_LIMIT)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-400 block">الرصيد المتاح حالياً</span>
                    <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 font-mono">
                      {formatCurrency(instapayBalance)}
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-400 block">متاح اليوم (حد 120 ألف)</span>
                    <span className={`text-xs sm:text-sm font-bold font-mono ${isInstapayDailyExhausted || isInstapayOverDailyLimit ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {formatCurrency(instapayStats.remainingDailyTransfer)}
                    </span>
                    {numAmount > 0 && (
                      <span className="text-[10px] block font-mono text-slate-400">
                        بعد: {formatCurrency(Math.max(0, instapayStats.remainingDailyTransfer - numAmount))}
                      </span>
                    )}
                  </div>

                  <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-rose-500 block">المخصوم شامل الخدمة (-)</span>
                    <span className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 font-mono">
                      {numAmount > 0 ? formatCurrency(instapayTotalDebited) : '0 ج.م'}
                    </span>
                    {numAmount > 0 && (
                      <span className="text-[10px] block font-mono text-slate-400">
                        رسوم: +{formatCurrency(instapayServiceFee)}
                      </span>
                    )}
                  </div>

                  <div className={`p-2 rounded-xl border transition-colors ${
                    isInstapayBlocked
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800'
                  }`}>
                    <span className={`text-[10px] block font-bold ${
                      isInstapayBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      المتبقي بعد التحويل
                    </span>
                    <span className={`text-xs sm:text-sm font-black font-mono ${
                      isInstapayBlocked ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                    }`}>
                      {formatCurrency(instapayRemainingAfter)}
                    </span>
                  </div>
                </div>

                {/* Service Fee Breakdown Strip */}
                <div className="px-3 py-2 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-[11px] font-bold text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    رسوم خدمة إنستاباي: 1 ج.م لكل 1,000 ج.م (بحد أقصى 20 ج.م)
                  </span>
                  {numAmount > 0 && (
                    <span className="font-mono font-black inline-flex flex-wrap items-center gap-1.5" dir="rtl">
                      <span>{formatCurrency(numAmount)}</span>
                      <span>+</span>
                      <span>{formatCurrency(instapayServiceFee)}</span>
                      <span>=</span>
                      <span>{formatCurrency(instapayTotalDebited)}</span>
                    </span>
                  )}
                </div>

                {isInstapayOverSingleLimit ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>الحد الأقصى للتحويل في العملية الواحدة عبر إنستاباي هو 70,000 ج.م!</span>
                  </div>
                ) : isInstapayDailyExhausted ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 text-xs font-bold border border-amber-300 dark:border-amber-800">
                    <Lock className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>تم بلوغ الحد الأقصى للتحويل اليومي من هذا الحساب (120,000 ج.م في اليوم).</span>
                  </div>
                ) : isInstapayOverDailyLimit ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>المبلغ يتجاوز المتبقي من الحد اليومي للحساب ({formatCurrency(instapayStats.remainingDailyTransfer)} متبقية من أصل 120,000 ج.م اليوم).</span>
                  </div>
                ) : isInstapayOverBalance && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>تنبيه: إجمالي المخصوم ({formatCurrency(numAmount)} + رسوم {formatCurrency(instapayServiceFee)} = {formatCurrency(instapayTotalDebited)}) أكبر من الرصيد المتوفر ({formatCurrency(instapayBalance)})!</span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : transferChannel === 'instant_balance' ? (
          <div className="space-y-3">
            <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>اختر حساب فوري / أوباي / مصاري المحول منه:</span>
                  <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setModalData({ provider: expectedRecipientWalletType });
                    setActiveModal('addInstantBalance');
                  }}
                  className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                >
                  + إضافة رقم جديد
                </button>
              </div>

              {instantBalanceAccounts.length === 0 ? (
                <div className="text-center py-4 text-xs font-bold text-amber-600 dark:text-amber-400">
                  لا توجد أرقام مسجلة لـ فوري / أوباي / مصاري حالياً.
                </div>
              ) : !selectedInstantBalanceAcc && scopedInstantProvider ? (
                <div className="text-center py-3 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-800/60">
                  لا توجد أرقام {INSTANT_PROVIDERS[scopedInstantProvider]?.label || scopedInstantProvider} مسجلة للمحل حالياً. أضف رقماً أولاً أو اختر حساباً آخر.
                </div>
              ) : (
                <select
                  value={selectedInstantBalanceAcc?.id || ''}
                  onChange={(e) => setSelectedInstantBalanceAccountId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  required
                >
                  {instantBalanceAccounts.map((acc) => {
                    const pLabel = INSTANT_PROVIDERS[acc.provider]?.label || acc.provider;
                    const tLabel = getInstantTypeLabel(acc.numberType);
                    const balSummary = acc.provider === 'fawry'
                      ? `أساسي: ${formatCurrency(acc.balance || 0)} | كارت وهوا: ${formatCurrency(acc.cardAirBalance || 0)}`
                      : `الرصيد: ${formatCurrency(acc.balance || 0)}`;
                    return (
                      <option key={acc.id} value={acc.id}>
                        {pLabel} — {acc.label?.trim() || acc.phoneNumber} ({tLabel}) [{balSummary}]
                      </option>
                    );
                  })}
                </select>
              )}

              {selectedInstantBalanceAcc?.provider === 'fawry' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    اختر نوع الرصيد للتحويل منه (فوري):
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setInstantBalanceTarget('main')}
                      className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                        resolvedInstantBalanceTarget === 'main'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      الرصيد الأساسي ({formatCurrency(selectedInstantBalanceAcc.balance || 0)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstantBalanceTarget('card_air')}
                      className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                        resolvedInstantBalanceTarget === 'card_air'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      رصيد كارت وهوا ({formatCurrency(selectedInstantBalanceAcc.cardAirBalance || 0)})
                    </button>
                  </div>
                </div>
              )}
            </div>

            {selectedInstantBalanceAcc && (
              <div className="bg-slate-50 dark:bg-slate-800/80 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 grid grid-cols-3 gap-2 text-center">
                <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-400 block">الرصيد المتاح حالياً</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-slate-800 dark:text-slate-100">
                    {formatCurrency(instantBalanceAvail)}
                  </span>
                </div>
                <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-rose-500 block">المبلغ المحوّل (-)</span>
                  <span className="text-xs sm:text-sm font-black font-mono text-rose-600 dark:text-rose-400">
                    {numAmount > 0 ? formatCurrency(numAmount) : '0 ج.م'}
                  </span>
                </div>
                <div className={`p-2 rounded-xl border ${
                  isInstantBalanceEmpty || isInstantBalanceOver
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                }`}>
                  <span className="text-[10px] font-bold block">المتبقي بعد التحويل</span>
                  <span className="text-xs sm:text-sm font-black font-mono">
                    {formatCurrency(instantBalanceRemainingAfter)}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {/* Source Type Toggle (Only if opened generally without pre-selection) */}
            {!modalData?.isShopWallet && !modalData?.clientId && (
              <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setSourceType('shop')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    isShopMode
                      ? 'bg-red-600 text-white shadow-xs font-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>خطوط المحل ({shopWallets.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourceType('client')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                    !isShopMode
                      ? 'bg-red-600 text-white shadow-xs font-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>خطوط العملاء ({clients.length})</span>
                </button>
              </div>
            )}

            {/* Step 1: Select Source Line */}
            {isShopMode ? (
              <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-red-600" />
                    <span>اختر خط المحل المحول منه:</span>
                  </label>
                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-red-100 text-red-700 dark:bg-red-950/80 dark:text-red-300 border border-red-200 dark:border-red-900/50">
                    خطوط المحل فقط ({shopWallets.length} خط)
                  </span>
                </div>

                {shopWallets.length === 0 ? (
                  <div className="text-center py-4 text-xs font-bold text-amber-600 dark:text-amber-400">
                    لا توجد خطوط مسجلة للمحل حالياً. يمكنك إضافة خط جديد من تبويب المخزون &gt; أرقام وخطوط المحل.
                  </div>
                ) : (
                  <select
                    value={selectedWalletId}
                    onChange={(e) => setSelectedWalletId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold font-mono focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    required
                  >
                    {shopWallets.map(w => {
                      const s = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                      const carrier = resolveWalletCarrier(w);
                      const wBal = Math.max(0, Number(w.balance) || 0);
                      return (
                        <option key={w.id} value={w.id}>
                          {w.phoneNumber} ({carrier?.name || 'شبكة'}) - {w.label || 'خط المحل'} {wBal <= 0 ? `[⚠️ لا توجد سيولة بالخط]` : s.isLocked ? `[🔒 مقفول لتجاوز الليميت الشهري]` : s.isDailyTransferExhausted ? `[🔒 اكتمل حد اليوم 60 ألف]` : `(السيولة: ${formatCurrency(wBal)} | متاح تحويل: ${formatCurrency(s.availableToTransfer)})`}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                {/* Customer select with Search */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-red-600" />
                    <span>العميل</span>
                  </label>
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={sourceClientSearch}
                        onChange={(e) => setSourceClientSearch(e.target.value)}
                        placeholder="ابحث بالاسم أو الرقم..."
                        className="w-full pr-8 pl-7 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40"
                      />
                      {sourceClientSearch && (
                        <button
                          type="button"
                          onClick={() => setSourceClientSearch('')}
                          className="p-0.5 text-slate-400 hover:text-slate-600 absolute left-2 top-1/2 -translate-y-1/2"
                          title="مسح البحث"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <select
                      value={selectedClientId}
                      onChange={(e) => setSelectedClientId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-2 focus:ring-red-500/50"
                      required
                    >
                      {filteredSourceClients.length === 0 ? (
                        <option value="">لا يوجد عميل مطابق للبحث</option>
                      ) : (
                        filteredSourceClients.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.wallets?.length || 0} أرقام)
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                {/* Wallet Number select */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-red-600" />
                    <span>الرقم المحول منه (المحفظة)</span>
                  </label>
                  <select
                    value={selectedWalletId}
                    onChange={(e) => setSelectedWalletId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-bold font-mono focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    required
                  >
                    {filteredSourceWallets.map(w => {
                      const s = calculateWalletStats(w, transactions);
                      return (
                        <option key={w.id} value={w.id}>
                          {w.phoneNumber} - {w.label} (متبقي: {formatCurrency(s.remainingLimit)})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            )}

            {/* Live Calculation Banner - For shop lines, show ACTUAL LIQUIDITY balance + daily 60k & monthly 200k limits */}
            {walletStats && (
              <div className="bg-slate-50 dark:bg-slate-800/80 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 flex flex-wrap items-center justify-between gap-1">
                  <span>{isShopMode ? 'الرصيد الفعلي (السيولة) وحدود التحويل:' : 'الحساب المباشر لليميت المحفظة:'}</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    الليميت الشهري: {formatCurrency(walletStats.totalLimit)}
                  </span>
                </div>

                {isShopMode ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className={`p-2 rounded-xl border ${
                      isBalanceEmpty || isOverBalance
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800'
                        : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50'
                    }`}>
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold block">رصيد السيولة الفعلي بالخط</span>
                      <span className="text-xs sm:text-sm font-black text-rose-700 dark:text-rose-200 font-mono">
                        {formatCurrency(walletLiquidity)}
                      </span>
                      {numAmount > 0 && (
                        <span className={`text-[10px] block font-mono font-bold ${isOverBalance ? 'text-rose-600' : 'text-slate-500 dark:text-slate-400'}`}>
                          بعد: {formatCurrency(liquidityAfter)}
                        </span>
                      )}
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">متاح اليوم (حد 60 ألف)</span>
                      <span className={`text-xs sm:text-sm font-bold font-mono ${walletStats.isDailyTransferExhausted || isOverDailyLimit ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {formatCurrency(walletStats.remainingDailyTransfer)}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">الليميت الشهري المتبقي</span>
                      <span className={`text-xs sm:text-sm font-bold font-mono ${isOverLimit ? 'text-rose-600' : 'text-slate-800 dark:text-slate-200'}`}>
                        {formatCurrency(currentRemaining)}
                      </span>
                      {numAmount > 0 && (
                        <span className="text-[10px] block font-mono text-slate-400">
                          بعد: {formatCurrency(remainingAfter)}
                        </span>
                      )}
                    </div>

                    <div className={`p-2 rounded-xl border transition-colors ${
                      isBlocked
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800'
                        : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800'
                    }`}>
                      <span className={`text-[10px] block font-bold ${
                        isBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        متاح تحويله فعلياً الآن
                      </span>
                      <span className={`text-xs sm:text-sm font-black font-mono ${
                        isBlocked ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                      }`}>
                        {formatCurrency(walletStats.availableToTransfer)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">الليميت الشهري المتبقي</span>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 font-mono">
                        {formatCurrency(currentRemaining)}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-400 block">متاح تحويله اليوم (من 60 ألف)</span>
                      <span className={`text-xs sm:text-sm font-bold font-mono ${walletStats.isDailyTransferExhausted ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {formatCurrency(walletStats.remainingDailyTransfer)}
                      </span>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-rose-500 block">المبلغ المخصوم (-)</span>
                      <span className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 font-mono">
                        {numAmount > 0 ? formatCurrency(numAmount) : '0 ج.م'}
                      </span>
                    </div>

                    <div className={`p-2 rounded-xl border transition-colors ${
                      isOverLimit || isOverDailyLimit
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800'
                        : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800'
                    }`}>
                      <span className={`text-[10px] block font-bold ${
                        isOverLimit || isOverDailyLimit ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        المتبقي بعد الخصم
                      </span>
                      <span className={`text-xs sm:text-sm font-black font-mono ${
                        isOverLimit || isOverDailyLimit ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                      }`}>
                        {formatCurrency(remainingAfter)}
                      </span>
                    </div>
                  </div>
                )}

                {isShopMode && isBalanceEmpty ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>رصيد السيولة الفعلي في هذا الخط (0 ج.م). ليميت الخط مجرد رقم وحد أقصى للسحب وليس رصيداً فعلياً — يرجى شحن الخط بالسيولة أولاً.</span>
                  </div>
                ) : isShopMode && isOverBalance ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>المبلغ المطلوب ({formatCurrency(numAmount)}) أكبر من رصيد السيولة الفعلي المتاح بالخط ({formatCurrency(walletLiquidity)})!</span>
                  </div>
                ) : isLocked ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200 text-xs font-bold border border-rose-300 dark:border-rose-800">
                    <Lock className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>تم قفل هذا الرقم لتجاوز الحد الشهري (200,000 ج.م). لا يمكن إجراء تحويلات منه حتى 1/{walletStats.nextResetDateShort.split('/')[1]}!</span>
                  </div>
                ) : isDailyTransferExhausted ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-200 text-xs font-bold border border-amber-300 dark:border-amber-800">
                    <Lock className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>تم الوصول للحد الأقصى للتحويل اليومي من هذا الرقم (60,000 ج.م في اليوم). لا يمكن تحويل المزيد اليوم.</span>
                  </div>
                ) : isOverDailyLimit ? (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>تنبيه: المبلغ المدخل يتجاوز المتبقي من الحد اليومي المسموح به لهذا الرقم ({formatCurrency(walletStats.remainingDailyTransfer)} متبقية من أصل 60,000 ج.م اليوم).</span>
                  </div>
                ) : isOverLimit ? (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-100/80 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>تنبيه: المبلغ المدخل يتجاوز الليميت الشهري المتبقي في هذه المحفظة بمقدار {formatCurrency(Math.abs(remainingAfter))}.</span>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Step 2: Destination & Amount */}
        <div className="space-y-3">
          
          {/* Recipient Destination Header / Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 px-1">
              <Send className="w-3.5 h-3.5 text-red-600 rotate-180" />
              <span>جهة التحويل (المحول إليه):</span>
            </span>

            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700 shadow-2xs">
              {isFawryTransfer ? (
                <>
                  <button
                    type="button"
                    disabled={clients.length === 0}
                    onClick={() => handleSwitchToClientRecipient()}
                    className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      recipientMode === 'client'
                        ? 'bg-emerald-600 text-white shadow-xs font-black'
                        : clients.length === 0
                        ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title={clients.length === 0 ? 'لا يوجد عملاء مسجلين حالياً' : 'التحويل لأحد عملاء المحل فقط'}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>عملاء المحل ({clients.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRecipientMode('retail_machine');
                      setRecipientClientId('');
                      setRecipientWalletId('');
                      setRecipientPhone(selectedRetailMachineObj?.phoneNumber || '');
                    }}
                    className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      recipientMode === 'retail_machine'
                        ? 'bg-blue-600 text-white shadow-xs font-black'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>مكنة التجزئة ({fawryRetailMachines.length})</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRecipientMode('unregistered');
                      setRecipientClientId('');
                      setRecipientWalletId('');
                      setRecipientPhone('');
                    }}
                    className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      recipientMode === 'unregistered'
                        ? transferChannel === 'instapay'
                          ? 'bg-blue-600 text-white shadow-xs font-black'
                          : 'bg-red-600 text-white shadow-xs font-black'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{transferChannel === 'instapay' ? 'رقم أو IPA يدوي' : 'رقم غير مسجل (يدوي)'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={clients.length === 0}
                    onClick={() => handleSwitchToClientRecipient()}
                    className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 ${
                      recipientMode === 'client'
                        ? transferChannel === 'instapay'
                          ? 'bg-blue-600 text-white shadow-xs font-black'
                          : 'bg-red-600 text-white shadow-xs font-black'
                        : clients.length === 0
                        ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title={clients.length === 0 ? 'لا يوجد عملاء مسجلين حالياً' : 'اختيار عميل مسجل من الدليل'}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>عميل مسجل ({clients.length})</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* If Fawry Retail Machine Mode: Pick target Fawry Retail Machine */}
          {isFawryTransfer && recipientMode === 'retail_machine' && (
            <div className="p-3.5 rounded-2xl border bg-blue-50/60 dark:bg-blue-950/25 border-blue-200/80 dark:border-blue-900/50 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-black text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>اختر مكنة التجزئة المستلمة للرصيد (فوري):</span>
                  <span className="text-rose-500 font-black">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setModalData({ provider: 'fawry', numberType: 'retail_machine' });
                    setActiveModal('addInstantBalance');
                  }}
                  className="text-[11px] font-black text-blue-700 dark:text-blue-300 hover:underline shrink-0"
                >
                  + إضافة مكنة تجزئة
                </button>
              </div>

              {fawryRetailMachines.length === 0 ? (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>لا توجد مكنة تجزئة مسجلة لـ فوري حالياً.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setModalData({ provider: 'fawry', numberType: 'retail_machine' });
                      setActiveModal('addInstantBalance');
                    }}
                    className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black"
                  >
                    + تسجيل مكنة تجزئة الآن
                  </button>
                </div>
              ) : (
                <select
                  value={selectedRetailMachineObj?.id || ''}
                  onChange={(e) => {
                    setTargetRetailMachineId(e.target.value);
                    const picked = fawryRetailMachines.find((m) => m.id === e.target.value);
                    setRecipientPhone(picked?.phoneNumber || '');
                  }}
                  className="w-full h-11 px-3 text-sm font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  required
                >
                  {fawryRetailMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label?.trim() ? `${m.label} — ` : ''}{m.phoneNumber} (مكنة تجزئة) — رصيد حالي: {formatCurrency(m.balance || 0)}
                    </option>
                  ))}
                </select>
              )}

              {selectedRetailMachineObj && numAmount > 0 && (
                <p className="text-[11px] font-bold text-blue-800 dark:text-blue-200">
                  💡 رصيد مكنة التجزئة بعد التحويل:{' '}
                  <span className="font-mono font-black">
                    {formatCurrency((Number(selectedRetailMachineObj.balance) || 0) + numAmount)}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* If Registered Client Mode: Choose Client and their line */}
          {recipientMode === 'client' && (
            <div className={`p-3.5 rounded-2xl border space-y-3 ${
              transferChannel === 'instapay'
                ? 'bg-blue-50/60 dark:bg-blue-950/25 border-blue-200/70 dark:border-blue-900/40'
                : 'bg-red-50/60 dark:bg-red-950/25 border-red-200/70 dark:border-red-900/40'
            }`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                
                {/* 1. Client Select with optional quick filter */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 h-6">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <User className={`w-3.5 h-3.5 ${transferChannel === 'instapay' ? 'text-blue-600' : 'text-red-600'}`} />
                      <span>اختر العميل المستلم:</span>
                      <span className="text-rose-500 font-black">*</span>
                    </label>
                    {clients.length > 5 && (
                      <span className="text-[10px] text-slate-400">
                        {filteredRecipientClients.length} من أصل {clients.length}
                      </span>
                    )}
                  </div>
                  
                  {clients.length > 5 && (
                    <div className="mb-1.5">
                      <input
                        type="text"
                        placeholder="🔍 ابحث عن العميل بالاسم أو الرقم..."
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                        className="w-full px-2.5 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-red-500"
                      />
                    </div>
                  )}

                  <select
                    value={recipientClientId}
                    onChange={(e) => handleSelectRecipientClient(e.target.value)}
                    className="w-full h-11 px-3 text-sm font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
                    required
                  >
                    <option value="" disabled>-- اضغط لاختيار العميل --</option>
                    {filteredRecipientClients.map(c => {
                      const matchCount = filterClientWalletsByServiceType(c.wallets, expectedRecipientWalletType).length;
                      return (
                        <option key={c.id} value={c.id}>
                          {c.name} ({matchCount} {expectedRecipientTypeMeta.name})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* 2. Wallet Line Select */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 h-6">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Smartphone className={`w-3.5 h-3.5 ${transferChannel === 'instapay' ? 'text-blue-600' : 'text-red-600'}`} />
                      <span>اختر رقم ({expectedRecipientTypeMeta.name}):</span>
                      <span className="text-rose-500 font-black">*</span>
                    </label>
                    {selectedRecipientWallet && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                        {resolveWalletCarrier(selectedRecipientWallet)?.name || expectedRecipientTypeMeta.name}
                      </span>
                    )}
                  </div>

                  {clients.length > 5 && <div className="hidden sm:block h-[30px]" />}

                  {selectedRecipientClient ? (
                    channelMatchedRecipientWallets.length > 0 ? (
                      <select
                        value={recipientWalletId}
                        onChange={(e) => handleSelectRecipientWallet(e.target.value)}
                        className="w-full h-11 px-3 text-sm font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
                        required
                      >
                        {filteredRecipientWallets.map(w => {
                          const carrier = resolveWalletCarrier(w);
                          const typeName = carrier?.name || expectedRecipientTypeMeta.name;
                          return (
                            <option key={w.id} value={w.id}>
                              {w.phoneNumber} ({typeName}){w.label && w.label !== typeName ? ` - ${w.label}` : ''}
                            </option>
                          );
                        })}
                      </select>
                    ) : (
                      <div className="h-11 px-3 flex items-center text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl">
                        لا توجد أرقام ({expectedRecipientTypeMeta.name}) مسجلة لهذا العميل حالياً.
                      </div>
                    )
                  ) : (
                    <div className="h-11 px-3 flex items-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                      اختر العميل أولاً لعرض أرقامه
                    </div>
                  )}
                </div>
              </div>

              {/* Option to automatically record as recharge in client's account */}
              {selectedRecipientClient && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={recordClientRecharge}
                      onChange={(e) => setRecordClientRecharge(e.target.checked)}
                      className="w-4 h-4 rounded text-red-600 focus:ring-red-500/30 border-slate-300 dark:border-slate-600 accent-red-600"
                    />
                    <div>
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        {recordClientRecharge && paymentType === 'deferred'
                          ? 'تسجيل التحويل كشحن رصيد/آجل في كشف حساب العميل'
                          : 'تسجيل التحويل في كشف حساب العميل'}
                      </span>
                      {recordClientRecharge && paymentType === 'deferred' && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                          (يتم خصم التحويل من الرصيد وقيد المبلغ في كشف حساب "{selectedRecipientClient.name}" وزيادة المديونية تلقائياً)
                        </span>
                      )}
                    </div>
                  </label>

                  {/* ✅ Payment Type: Pay Now vs Deferred */}
                  {recordClientRecharge && (
                    <div className="space-y-2.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                        طريقة سداد العميل
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaymentType('immediate')}
                          className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                            paymentType === 'immediate'
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>دفع فوري في وقتها</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentType('deferred')}
                          className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                            paymentType === 'deferred'
                              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>آجل (سيسدد لاحقاً)</span>
                        </button>
                      </div>

                      {paymentType === 'immediate' ? (
                        <div className="space-y-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
                            طريقة الدفع / التحصيل الفوري (مرتبطة مباشرة برأس المال):
                          </span>
                          <div className={`grid gap-2 ${transferChannel === 'instapay' ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'}`}>
                            <button
                              type="button"
                              onClick={() => setImmediatePaymentMethod('cash')}
                              className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                                immediatePaymentMethod === 'cash'
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                <Banknote className="w-3.5 h-3.5" />
                                <span>نقدي (كاش)</span>
                              </div>
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                                immediatePaymentMethod === 'cash' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-200/60 dark:bg-slate-700'
                              }`}>
                                {formatCurrency(treasury?.drawerCash || 0)}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setImmediatePaymentMethod('vodafone_cash')}
                              className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                                immediatePaymentMethod === 'vodafone_cash'
                                  ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                <Smartphone className="w-3.5 h-3.5" />
                                <span>فودافون كاش</span>
                                <span
                                  className={`text-[9px] px-1 rounded font-mono font-black ${
                                    immediatePaymentMethod === 'vodafone_cash' ? 'bg-black/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                  dir="ltr"
                                >
                                  ×0.99
                                </span>
                              </div>
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                                immediatePaymentMethod === 'vodafone_cash' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-200/60 dark:bg-slate-700'
                              }`}>
                                {formatCurrency(treasury?.vodafoneCash || 0)}
                              </span>
                            </button>

                            {transferChannel !== 'instapay' && (
                              <button
                                type="button"
                                onClick={() => setImmediatePaymentMethod('instapay')}
                                className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                                  immediatePaymentMethod === 'instapay'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <div className="flex items-center gap-1">
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>إنستاباي</span>
                                </div>
                                <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                                  immediatePaymentMethod === 'instapay' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-200/60 dark:bg-slate-700'
                                }`}>
                                  {formatCurrency(treasury?.instapay || 0)}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setImmediatePaymentMethod('bank')}
                              className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                                immediatePaymentMethod === 'bank'
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-1">
                                <Landmark className="w-3.5 h-3.5" />
                                <span>تحويل بنكي</span>
                              </div>
                              <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                                immediatePaymentMethod === 'bank' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-200/60 dark:bg-slate-700'
                              }`}>
                                {formatCurrency(treasury?.bankAccounts || 0)}
                              </span>
                            </button>
                          </div>

                          <InstantMasterPicker
                            paymentMethod={immediatePaymentMethod}
                            onSelectMethod={(key, defaultId) => {
                              setImmediatePaymentMethod(key);
                              setImmediateInstantAccountId(defaultId || '');
                            }}
                            selectedAccountId={immediateInstantAccountId}
                            onSelectAccountId={setImmediateInstantAccountId}
                            accounts={instantBalanceAccounts}
                          />

                          {immediatePaymentMethod === 'vodafone_cash' && (
                            <div className="space-y-2">
                              {immediateBaseForVodafone > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs">
                                  <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-200">
                                    <Smartphone className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span className="font-bold">حساب فودافون كاش (المبلغ × 0.99):</span>
                                  </div>
                                  <div className="font-mono font-bold text-rose-900 dark:text-rose-100 flex items-center gap-1.5" dir="ltr">
                                    <span>{formatCurrency(immediateBaseForVodafone)} × 0.99</span>
                                    <span>=</span>
                                    <span className="text-sm font-black text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-rose-200 dark:border-rose-800">
                                      {formatCurrency(effectiveImmediateVodafonePaid)}
                                    </span>
                                  </div>
                                </div>
                              )}

                              <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 space-y-2">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                                    <Store className="w-3.5 h-3.5 text-rose-600" />
                                    <span>اختر خط فودافون كاش المستلم (يضاف للخط ولإجمالي فودافون كاش):</span>
                                  </label>
                                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                    {shopWallets?.length || 0} خط مسجل
                                  </span>
                                </div>
                                <select
                                  value={immediateShopWalletId}
                                  onChange={(e) => setImmediateShopWalletId(e.target.value)}
                                  className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/50"
                                >
                                  {(shopWallets || []).length === 0 && (
                                    <option value="">-- لا توجد خطوط محل مسجلة (سيتم الإيداع في إجمالي فودافون كاش فقط) --</option>
                                  )}
                                  {(shopWallets || []).map(w => {
                                    const wStats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                                    return (
                                      <option key={w.id} value={w.id}>
                                        {w.label || 'خط المحل'} ({w.phoneNumber}) - رصيد: {formatCurrency(w.balance || 0)} | متاح استقبال: {formatCurrency(wStats.remainingIncomingLimit)}
                                      </option>
                                    );
                                  })}
                                </select>
                                {isImmediateShopReceiveOver && (
                                  <p className="text-[11px] font-black text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700">
                                    ⚠️ تنبيه: خط ({immediateShopWalletObj?.label}) سيتجاوز حد الـ 200,000 ج.م سيولة! يمكنك الاستمرار وإتمام العملية مع التنبيه.
                                  </p>
                                )}
                              </div>

                              {immediateVodafoneDiff > 0 && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-xl">
                                  ⚠️ سيتبقى فرق الضريبة ({formatCurrency(immediateVodafoneDiff)}) على حساب العميل الآجل.
                                </p>
                              )}
                            </div>
                          )}

                          {immediatePaymentMethod === 'instapay' && instapayAccounts.length > 0 && (
                            <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 space-y-2">
                              <div className="flex items-center justify-between">
                                <label className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                                  <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                                  <span>اختر حساب إنستاباي المستلم:</span>
                                </label>
                                <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                                  {instapayAccounts.length} حساب مسجل
                                </span>
                              </div>
                              <select
                                value={immediateInstapayId}
                                onChange={(e) => setImmediateInstapayId(e.target.value)}
                                className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl text-slate-800 dark:text-slate-200"
                              >
                                {instapayAccounts.map(acc => (
                                  <option key={acc.id} value={acc.id}>
                                    {acc.accountName}{acc.handle ? ` - (${acc.handle})` : ''} [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded-lg">
                          ⚠️ سيُقيَّد المبلغ كدين مؤجل على العميل ويمكنه السداد لاحقاً من جزئية الحساب
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Amount and Recipient Phone Inputs - Perfectly Aligned Side by Side */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 items-start">
            
            {/* Col 1: Transfer Amount */}
            <div>
              <div className="flex items-center justify-between mb-1.5 h-6">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <span>مبلغ التحويل (ج.م)</span>
                  <span className="text-rose-500 font-black text-sm">*</span>
                </label>
              </div>
              <div className="relative">
                <NumericInput
                  autoFocus
                  placeholder="مثال: 5000"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`w-full h-11 pl-3 pr-4 text-base font-black bg-slate-50 dark:bg-slate-800 rounded-xl focus:outline-none transition-all ${
                    (transferChannel === 'instapay' ? isInstapayBlocked : isOverLimit)
                      ? 'text-rose-600 border-2 border-rose-500 focus:ring-2 focus:ring-rose-500/50'
                      : transferChannel === 'instapay'
                      ? 'text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-blue-500/50'
                      : 'text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-red-500/50'
                  }`}
                  required
                />
                <span className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold ${
                  (transferChannel === 'instapay' ? isInstapayBlocked : isOverLimit) ? 'text-rose-500' : 'text-slate-400'
                }`}>
                  ج.م
                </span>
              </div>
              {(transferChannel === 'instapay' ? isInstapayBlocked : transferChannel === 'instant_balance' ? (isInstantBalanceEmpty || isInstantBalanceOver) : isOverLimit) && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {transferChannel === 'instapay'
                      ? (isInstapayOverSingleLimit
                          ? `الحد الأقصى للعملية الواحدة ${formatCurrency(INSTAPAY_SINGLE_TX_LIMIT)}`
                          : isInstapayDailyExhausted || isInstapayOverDailyLimit
                          ? `يتجاوز حد اليوم المتبقي (${formatCurrency(instapayStats.remainingDailyTransfer)} من 120,000 ج.م)`
                          : `المبلغ + الرسوم (${formatCurrency(instapayTotalDebited)}) يتجاوز الرصيد (${formatCurrency(instapayBalance)})`)
                      : transferChannel === 'instant_balance'
                      ? `المبلغ يتجاوز الرصيد المتاح (${formatCurrency(instantBalanceAvail)})`
                      : `المبلغ يتجاوز الليميت المتاح (${formatCurrency(currentRemaining)}). قم بتقليل المبلغ.`}
                  </span>
                </p>
              )}
            </div>

            {/* Col 2: Recipient Phone */}
            <div>
              <div className="flex items-center justify-between mb-1.5 h-6">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 whitespace-nowrap">
                  <span>{transferChannel === 'instapay' ? 'المحول إليه (رقم / IPA)' : transferChannel === 'instant_balance' ? 'المحول إليه (رقم / كود)' : 'رقم المحول إليه'}</span>
                  <span className="text-rose-500 font-black text-sm">*</span>
                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-1.5 py-0.2 rounded">
                    مطلوب
                  </span>
                  {recipientMode === 'retail_machine' && selectedRetailMachineObj && (
                    <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-1.5 py-0.2 rounded truncate max-w-[130px]">
                      {selectedRetailMachineObj.label?.trim() || 'مكنة تجزئة'}
                    </span>
                  )}
                  {recipientMode === 'client' && selectedRecipientClient && (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.2 rounded truncate max-w-[120px]">
                      {selectedRecipientClient.name}
                    </span>
                  )}
                </label>
                {transferChannel === 'instapay' ? (
                  recipientPhone.includes('@') ? (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 shrink-0">
                      عنوان IPA
                    </span>
                  ) : recipientCarrier ? (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 shrink-0">
                      {recipientCarrier.name}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono shrink-0" dir="ltr">
                      هاتف أو IPA
                    </span>
                  )
                ) : recipientCarrier ? (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 shrink-0">
                    {recipientCarrier.name}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono shrink-0" dir="ltr">
                    {transferChannel === 'instant_balance' ? 'هاتف أو رقم حساب' : '010/011/012/015'}
                  </span>
                )}
              </div>

              <div className="relative">
                <input
                  type={transferChannel === 'wallet' ? 'tel' : 'text'}
                  required
                  maxLength={transferChannel === 'wallet' ? 11 : 50}
                  placeholder={transferChannel === 'instapay' ? '010XXXXXXXX أو username@instapay' : transferChannel === 'instant_balance' ? '010XXXXXXXX أو رقم الحساب' : '010XXXXXXXX'}
                  value={recipientPhone}
                  readOnly={recipientMode === 'client' || recipientMode === 'retail_machine'}
                  onChange={(e) => {
                    if (recipientMode === 'unregistered') {
                      if (transferChannel === 'wallet') {
                        setRecipientPhone(cleanEgyptianPhone(e.target.value));
                      } else {
                        setRecipientPhone(e.target.value);
                      }
                    }
                  }}
                  className={`w-full h-11 px-3.5 text-base font-bold font-mono text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border rounded-xl focus:outline-none focus:ring-2 transition-all ${
                    (transferChannel === 'wallet' ? isRecipientValid : recipientPhone.trim().length >= 3)
                      ? 'border-emerald-500 focus:ring-emerald-500/40 bg-emerald-50/10'
                      : !recipientPhone.trim()
                      ? 'border-slate-300 dark:border-slate-700 focus:border-rose-500 focus:ring-rose-500/40'
                      : 'border-rose-500 focus:ring-rose-500/40 bg-rose-50/10'
                  } ${(recipientMode === 'client' || recipientMode === 'retail_machine') ? 'cursor-default bg-slate-100/70 dark:bg-slate-800/80' : ''}`}
                  dir="ltr"
                />
              </div>

              {transferChannel === 'wallet' && recipientPhoneError ? (
                <p className="text-[11px] text-rose-500 font-bold mt-1 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{recipientPhoneError}</span>
                </p>
              ) : (transferChannel === 'wallet' ? isRecipientValid : recipientPhone.trim().length >= 3) ? (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
                  <span>✓ {transferChannel === 'instapay' ? (recipientPhone.includes('@') ? 'عنوان إنستاباي صحيح' : 'رقم المستلم مدخل') : transferChannel === 'instant_balance' ? 'بيان المستلم مدخل' : `رقم مصري صحيح (${recipientCarrier?.name})`}{recipientMode === 'client' && selectedRecipientClient ? ` - العميل: ${selectedRecipientClient.name}` : ''}</span>
                </p>
              ) : null}

              {/* Smart hint if manual number matches a registered client */}
              {matchedClient && (
                <div className="mt-1.5 p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-between text-xs">
                  <span className="text-blue-800 dark:text-blue-200 font-bold flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>هذا الرقم مسجل للعميل: <strong>{matchedClient.client.name}</strong></span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSwitchToClientRecipient(matchedClient.client, matchedClient.wallet)}
                    className="px-2 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] transition-colors shrink-0"
                  >
                    تحديد كعميل مسجل
                  </button>
                </div>
              )}
            </div>

          </div>
        </div>

        {/* InstaPay Transfer Commission: بدون | إضافة + (5..10 EGP per 1000) */}
        {transferChannel === 'instapay' && (
          <div className="space-y-2">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200">عمولة التحويلة:</span>
                  <div className="inline-flex items-center bg-slate-200/70 dark:bg-slate-900 p-0.5 rounded-lg gap-0.5">
                    <button
                      type="button"
                      onClick={() => setInstapayCommMode('none')}
                      className={`px-3 py-1 rounded-md text-[11px] font-black transition-all ${
                        instapayCommMode === 'none'
                          ? 'bg-slate-700 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      بدون
                    </button>
                    <button
                      type="button"
                      onClick={() => setInstapayCommMode('add')}
                      className={`px-3 py-1 rounded-md text-[11px] font-black transition-all ${
                        instapayCommMode === 'add'
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                      }`}
                    >
                      إضافة +
                    </button>
                  </div>
                </div>

                {instapayCommMode === 'add' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[5, 6, 7, 8, 9, 10].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setInstapayCommRate(String(rate))}
                        className={`px-2 py-1 rounded-lg text-[11px] font-black font-mono border transition-all ${
                          Number(instapayCommRate) === rate
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50'
                        }`}
                      >
                        {rate}/1000
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {instapayCommMode === 'add' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <NumericInput
                      value={instapayCommRate}
                      onChange={(e) => setInstapayCommRate(e.target.value)}
                      placeholder="من 5 إلى 10"
                      dir="ltr"
                      className={`w-full pl-24 pr-3 py-1.5 text-xs sm:text-sm font-black font-mono text-center bg-white dark:bg-slate-900 border rounded-xl focus:outline-none focus:ring-2 ${
                        isInstapayCommRateInvalid
                          ? 'border-rose-400 text-rose-600 focus:ring-rose-500/40'
                          : 'border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 focus:ring-emerald-500/40'
                      }`}
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                      ج لكل 1,000
                    </span>
                  </div>

                  {numAmount > 0 && (
                    <span className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap" dir="rtl">
                      +{formatCurrency(instapaySaleCommCalc.feeAmount)}
                    </span>
                  )}
                </div>
              )}

              {isInstapayCommRateInvalid && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>يرجى إدخال قيمة بين 5 و 10 ج.م لكل 1,000 ج.م</span>
                </p>
              )}

              {instapayCommMode === 'add' && numAmount > 0 && !isInstapayCommRateInvalid && (
                <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex flex-wrap items-center gap-1.5 font-mono" dir="rtl">
                    <span>{formatCurrency(numAmount)}</span>
                    <span>+</span>
                    <span>{formatCurrency(instapaySaleCommCalc.feeAmount)}</span>
                  </span>
                  <span className="font-black font-mono inline-flex items-center gap-1" dir="rtl">
                    <span>= {formatCurrency(effectiveInstapaySaleTotal)} المطلوب من العميل</span>
                  </span>
                </div>
              )}
            </div>

            {canViewCostAndProfit && !isInstapayCommRateInvalid && numAmount > 0 && (hasInstapaySaleCommission || instapayServiceFee > 0) && (() => {
              const netProfit = Number((effectiveInstapaySaleTotal - instapayTotalDebited).toFixed(2));
              return (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 ${
                    netProfit > 0
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                      : netProfit === 0
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  <span>
                    إجمالي تكلفة الحساب (شامل خدمة {formatCurrency(instapayServiceFee)}): <strong className="font-mono">{formatCurrency(instapayTotalDebited)}</strong>
                  </span>
                  <span className="font-mono font-black" dir="ltr">
                    صافي الربح: {netProfit > 0 ? `+${formatCurrency(netProfit)}` : formatCurrency(netProfit)}
                  </span>
                </div>
              );
            })()}
          </div>
        )}

        {/* Instant Balance (Fawry / Opay / Masary) Cost/Profit Preview (No Sale Commission) */}
        {transferChannel === 'instant_balance' && recipientMode !== 'retail_machine' && (
          <div className="space-y-2">
            {canViewCostAndProfit && instantBalanceCostInfo.hasCostBasis && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                <span>متوسط تكلفة شراء الرصيد على هذا الخط:</span>
                <span className="font-mono font-black" dir="ltr">×{Number(instantBalanceCostInfo.costRate.toFixed(4))}</span>
              </div>
            )}

            {instantSaleEval && (canViewCostAndProfit || instantSaleEval.isLoss) && (
              instantSaleEval.isLoss ? (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center justify-between gap-2">
                  <span>⚠️ تنبيه: سعر البيع أقل من تكلفة الرصيد</span>
                  {canViewCostAndProfit && (
                    <span className="font-mono font-black" dir="ltr">{formatCurrency(instantSaleEval.profit)}</span>
                  )}
                </div>
              ) : canViewCostAndProfit && instantSaleEval.profit !== 0 ? (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2">
                  <span>تكلفة الرصيد: <strong className="font-mono">{formatCurrency(instantSaleEval.costBasis)}</strong></span>
                  <span className="font-mono font-black" dir="ltr">ربح البيع: +{formatCurrency(instantSaleEval.profit)}</span>
                </div>
              ) : null
            )}
          </div>
        )}

        {/* Shop Line Transfer Commission & Cost-Based Profit/Loss Alert */}
        {transferChannel === 'wallet' && isShopMode && (
          <div className="space-y-2">
            {canViewCostAndProfit && shopCostInfo.hasCostBasis && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                <span>متوسط تكلفة شراء الرصيد على هذا الخط:</span>
                <span className="font-mono font-black" dir="ltr">×{Number(shopCostInfo.costRate.toFixed(4))}</span>
              </div>
            )}

            <ClientCommissionControl
              compact={false}
              allowNone
              title="عمولة البيع:"
              baseAmount={numAmount}
              commission={shopCommission}
              summaryLabel="سعر البيع"
            />

            {shopSaleEval && (
              shopSaleEval.isLoss ? (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold space-y-1 animate-fadeIn">
                  <div className="flex items-center justify-between gap-2 font-black">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>⚠️ تنبيه خسارة مؤكدة في هذه البيعة!</span>
                    </span>
                    {canViewCostAndProfit && (
                      <span className="font-mono" dir="ltr">{formatCurrency(shopSaleEval.profit)}</span>
                    )}
                  </div>
                  {canViewCostAndProfit ? (
                    <p className="text-[11px] leading-relaxed">
                      تكلفة الرصيد عليك هي <strong>{formatCurrency(shopSaleEval.costBasis)}</strong> (معدل شراء ×{Number(shopCostInfo.costRate.toFixed(4))})، وسعر البيع الحالي هو <strong>{formatCurrency(shopSaleEval.saleAmount)}</strong> — ستخسر <strong>{formatCurrency(Math.abs(shopSaleEval.profit))}</strong>!
                    </p>
                  ) : (
                    <p className="text-[11px] leading-relaxed">
                      سعر البيع الحالي أقل من تكلفة الشراء المحددة للخط — يرجى مراجعة المدير أو تعديل العمولة!
                    </p>
                  )}
                </div>
              ) : canViewCostAndProfit && shopSaleEval.isBreakEven ? (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>⚠️ تنبيه تعادل (بدون ربح): نفس سعر التكلفة (×{Number(shopCostInfo.costRate.toFixed(4))})</span>
                  </span>
                  <span className="font-mono font-black">الربح: 0 ج.م</span>
                </div>
              ) : canViewCostAndProfit ? (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2">
                  <span>
                    تكلفة الشراء عليك: <strong className="font-mono">{formatCurrency(shopSaleEval.costBasis)}</strong> (×{Number(shopCostInfo.costRate.toFixed(4))})
                  </span>
                  <span className="font-mono font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                    ربح البيع: +{formatCurrency(shopSaleEval.profit)}
                  </span>
                </div>
              ) : null
            )}
          </div>
        )}

        {/* Step 3: Transaction Ref Code and Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1">
              <Hash className="w-3.5 h-3.5 text-slate-400" />
              <span>كود العملية / المرجع</span>
            </label>
            <input
              type="text"
              value={transactionCode}
              onChange={(e) => setTransactionCode(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              تاريخ وتوقيت التحويل
            </label>
            <input
              type="datetime-local"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="w-full px-2 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
          </div>

        </div>

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>ملاحظات أو بيان التحويل</span>
          </label>
          <input
            type="text"
            placeholder={transferChannel === 'instapay' ? "مثال: تحويل إنستاباي، سداد دفعة مورد، شحن محفظة..." : "مثال: دفعة مشتريات بضاعة، توريد عميل..."}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
          />
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            إلغاء
          </button>

          <button
            type="submit"
            disabled={isSubmitting || !isFormValid}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all ${
              !isFormValid
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300 dark:border-slate-700 shadow-none opacity-60'
                : transferChannel === 'instapay'
                ? 'btn-interactive bg-gradient-to-r from-blue-600 via-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-700 text-white shadow-md shadow-blue-600/30'
                : transferChannel === 'instant_balance'
                ? 'btn-interactive bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/30'
                : 'btn-interactive bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white shadow-md shadow-red-600/30'
            }`}
          >
            {transferChannel === 'instapay' ? (
              isInstapayOverSingleLimit ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>أقصى مبلغ للعملية 70,000 ج.م (معطل)</span>
                </>
              ) : isInstapayDailyExhausted ? (
                <>
                  <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>اكتمل حد اليوم 120 ألف (معطل)</span>
                </>
              ) : isInstapayOverDailyLimit ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>يتجاوز حد اليوم 120 ألف (معطل)</span>
                </>
              ) : isInstapayOverBalance ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>المبلغ + الرسوم يتجاوز الرصيد</span>
                </>
              ) : !numAmount ? (
                <span>ادخل مبلغ التحويل</span>
              ) : recipientMode === 'client' && !recipientClientId ? (
                <>
                  <User className="w-4 h-4 shrink-0 text-amber-300" />
                  <span>اختر العميل المستلم</span>
                </>
              ) : recipientMode === 'unregistered' && !recipientPhone.trim() ? (
                <>
                  <Zap className="w-4 h-4 shrink-0 text-amber-300" />
                  <span>ادخل مستلم إنستاباي</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4 text-amber-300" />
                  <span>تأكيد وتحويل إنستاباي</span>
                </>
              )
            ) : transferChannel === 'instant_balance' ? (
              isInstantBalanceEmpty || isInstantBalanceOver ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                  <span>الرصيد المتاح لا يكفي (معطل)</span>
                </>
              ) : !numAmount ? (
                <span>ادخل مبلغ التحويل</span>
              ) : isFawryTransfer && recipientMode === 'retail_machine' && !selectedRetailMachineObj ? (
                <>
                  <Store className="w-4 h-4 shrink-0 text-amber-200" />
                  <span>اختر مكنة التجزئة المستلمة</span>
                </>
              ) : recipientMode === 'client' && !recipientClientId ? (
                <>
                  <User className="w-4 h-4 shrink-0 text-amber-200" />
                  <span>اختر العميل المستلم</span>
                </>
              ) : recipientMode === 'unregistered' && !recipientPhone.trim() ? (
                <span>ادخل رقم أو كود المستلم</span>
              ) : (
                <>
                  <Send className="w-4 h-4 rotate-180" />
                  <span>تأكيد وتحويل الرصيد</span>
                </>
              )
            ) : isBalanceEmpty ? (
              <>
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>لا توجد سيولة بالخط (معطل)</span>
              </>
            ) : isOverBalance ? (
              <>
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>يتجاوز رصيد السيولة (معطل)</span>
              </>
            ) : isLocked ? (
              <>
                <Lock className="w-4 h-4 text-rose-500 shrink-0" />
                <span>الرقم مقفول شهرياً (معطل)</span>
              </>
            ) : isDailyTransferExhausted ? (
              <>
                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                <span>اكتمل حد اليوم 60 ألف (معطل)</span>
              </>
            ) : isOverDailyLimit ? (
              <>
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>يتجاوز حد اليوم (معطل)</span>
              </>
            ) : isOverLimit ? (
              <>
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>المبلغ يتجاوز الليميت (معطل)</span>
              </>
            ) : !numAmount ? (
              <>
                <span>ادخل مبلغ التحويل</span>
              </>
            ) : recipientMode === 'client' && !recipientClientId ? (
              <>
                <User className="w-4 h-4 shrink-0 text-amber-500" />
                <span>اختر العميل المستلم</span>
              </>
            ) : recipientMode === 'client' && !recipientWalletId ? (
              <>
                <Smartphone className="w-4 h-4 shrink-0 text-amber-500" />
                <span>اختر محفظة العميل المستلمة</span>
              </>
            ) : !recipientPhone.trim() ? (
              <>
                <Phone className="w-4 h-4 shrink-0 text-amber-500" />
                <span>ادخل رقم المحول إليه (مطلوب)</span>
              </>
            ) : !isRecipientValid ? (
              <>
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>رقم المستلم غير مكتمل (11 رقم)</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4 rotate-180" />
                <span>تأكيد وخصم التحويلة</span>
              </>
            )}
          </button>
        </div>

      </form>
    </dialog>
  );
}
