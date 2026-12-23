// Initialise payments gate — fail-closed on page load
(function() {
  var unlockBtn = document.getElementById("unlock-report");
  var leadPanel = document.querySelector(".lead-panel");
  if (unlockBtn) { unlockBtn.style.display = "none"; unlockBtn.disabled = true; }
  if (leadPanel) { leadPanel.style.display = "none"; }
})();

let mapInstance = null;

const valuations = [
  // Codex: all static valuations removed — API-only
];

const emptyValuation = {
  aliases: [],
  address: "Enter an address to start",
  addressZh: "请输入地址开始",
  type: "House",
  value: "Pending",
  valueZh: "待输入",
  midpoint: "Pending",
  midpointZh: "待输入",
  midpointValue: NaN,
  confidence: "Pending",
  confidenceZh: "待输入",
  status: "Pending",
  statusZh: "待输入",
  reasons: [
    "Enter a Melbourne property address to generate a first-layer estimate.",
    "Register after the estimate to unlock comparable sales, micro-location and planning checks."
  ],
  reasonsZh: [
    "请输入墨尔本房产地址，生成第一层估值。",
    "估值后注册，即可解锁可比成交、微位置和规划检查。"
  ],
  comparables: [],
  location: {
    rank: "Pending",
    type: "Pending",
    amenity: "Pending",
    parking: "Pending",
    rankZh: "待输入",
    typeZh: "待输入",
    amenityZh: "待输入",
    parkingZh: "待输入"
  },
  suburb: ["Suburb fundamentals will appear after an address is entered."],
  suburbZh: ["输入地址后会显示区域基本面。"],
  planning: {
    landSource: "Pending",
    granny: "Pending",
    approval: "Pending",
    landSourceZh: "待输入",
    grannyZh: "待输入",
    approvalZh: "待输入"
  },
  map: {}
};

const commercialPendingValuation = {
  aliases: [],
  address: "Commercial valuation module coming soon",
  addressZh: "商业地产估值模块后续开放",
  type: "Commercial",
  value: "Coming soon",
  valueZh: "后续开放",
  midpoint: "Pending",
  midpointZh: "待开放",
  midpointValue: NaN,
  confidence: "Pending",
  confidenceZh: "待开放",
  status: "Pending",
  statusZh: "待开放",
  reasons: [
    "Commercial property needs a separate valuation model and is not priced with the residential framework.",
    "Future checks will include rental income, lease term, tenant covenant, outgoings, cap rate and vacancy risk.",
    "For early commercial enquiries, leave contact details and send lease documents or income information for manual review."
  ],
  reasonsZh: [
    "商业地产需要独立估值模型，不能用住宅模型直接估。",
    "后续检查会包括租金收入、租约期限、租客质量、outgoings、cap rate 和空置风险。",
    "如果现在有商业地产咨询，可以留下联系方式，并补充租约或收益资料做人工复核。"
  ],
  comparables: [],
  location: {
    rank: "Trade area to be assessed",
    type: "Commercial catchment",
    amenity: "Tenant and customer access pending",
    parking: "Loading / customer parking pending",
    rankZh: "商圈等级待评估",
    typeZh: "商业覆盖区域",
    amenityZh: "租客和客流便利性待评估",
    parkingZh: "装卸 / 客户停车待评估"
  },
  suburb: [
    "Commercial analysis will review trade area, foot traffic, tenant mix, vacancy, competing supply and business exposure.",
    "Income evidence and lease documents are more important than residential-style bedroom/land comparisons.",
    "A commercial module will be built separately after the residential workflow is stable."
  ],
  suburbZh: [
    "商业地产分析会评估商圈、客流、租户组合、空置率、竞争供应和经营风险。",
    "收益证据和租约文件比住宅的房间数/土地比较更重要。",
    "商业地产模块会在住宅估值流程稳定后单独开发。"
  ],
  planning: {
    landSource: "Lease and income schedule required",
    granny: "Cap rate / yield model pending",
    approval: "Zoning, use and tenancy risk pending",
    landSourceZh: "需要租约和收益表",
    grannyZh: "Cap rate / yield 模型待开发",
    approvalZh: "Zoning、用途和租约风险待评估"
  },
  planningLabels: {
    en: ["Income evidence", "Yield / cap rate", "Use / tenancy risk"],
    zh: ["收益证据", "收益率 / cap rate", "用途 / 租约风险"]
  },
  modelNotes: [
    "Commercial model will be separate from residential: income, lease quality and market yield will be the primary valuation anchors.",
    "Future core fields: net income, lease expiry, options, WALE, tenant covenant, outgoings, incentives, vacancy, zoning/use and comparable yields."
  ],
  modelNotesZh: [
    "Commercial 模型会独立于住宅模型：收益、租约质量和市场 yield 会是主要估值锚点。",
    "后续核心字段：净收益、租约到期、续租权、WALE、租户质量、outgoings、incentives、空置率、zoning/use 和可比 yield。"
  ],
  map: {
    target: "C",
    station: "Trade area",
    shops: "Tenant mix",
    stationZh: "商圈",
    shopsZh: "租户组合"
  }
};

let unlocked = false;
let currentValuation = emptyValuation;
let selectedLvr = 0.6;
let language = (() => {
  try {
    return localStorage.getItem("aushomevalue.language") === "zh" ? "zh" : "en";
  } catch (e) {
    return "en";
  }
})();

// Phase 1E3D-1A: Report draft token (memory only, never localStorage/sessionStorage/Cookie)
var currentReportDraft = null;
// True only after a valuation has rendered; prevents the free registration CTA
// from becoming active before there is an estimate to unlock.
var hasValuationResult = false;
// Payments gate: fail-closed — only enabled when API returns paymentsEnabled === true
// When false: hide $3.99, skip checkout modal, and keep the free registration funnel.
var paymentsEnabled = false;
// { token, expiresAt (ISO string), address }
let activeInvestorTheme = null;
let uploadedEvidenceSummary = [];
const sentLeadNotificationKeys = new Set();

// Checkout state (Phase 1E3D-1A)
var checkoutAbortController = null;
var checkoutPending = false;
var checkoutGeneration = 0;

const marketSourceGroups = [
  {
    key: "googleMaps",
    name: "Google Maps",
    weight: 0,
    role: "Address existence, location and built-form map check",
    roleZh: "地址存在性、位置和建筑形态地图核验",
    url: ({ formattedAddress }) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formattedAddress)}`
  },
  {
    key: "realestate",
    name: "realestate.com.au",
    weight: 24,
    role: "Core sold/listing portal",
    roleZh: "核心成交 / 挂牌门户",
    url: ({ suburb, state, type }) => `https://www.realestate.com.au/sold/in-${encodeURIComponent(`${suburb} ${state}`)}/list-1?source=refinement&propertyTypes=${encodeURIComponent(type || "house")}`
  },
  {
    key: "domain",
    name: "Domain",
    weight: 22,
    role: "Core sold/listing portal",
    roleZh: "核心成交 / 挂牌门户",
    url: ({ suburb, state }) => `https://www.domain.com.au/sold-listings/${encodeURIComponent(`${suburb} ${state}`)}/`
  },
  {
    key: "agentResults",
    name: "Agent sold / auction results",
    weight: 14,
    role: "Local agency result confirmation",
    roleZh: "本地中介成交 / 拍卖结果确认",
    url: ({ address, suburb, state }) => `https://www.google.com/search?q=${encodeURIComponent(`${address} ${suburb} ${state} sold auction result agent`)}`
  },
  {
    key: "propertyComAu",
    name: "property.com.au",
    weight: 12,
    role: "Property profile and sold history",
    roleZh: "物业档案和成交历史",
    url: ({ address, suburb, state }) => `https://www.property.com.au/search?query=${encodeURIComponent(`${address} ${suburb} ${state}`)}`
  },
  {
    key: "avmProfile",
    name: "PropertyValue / OnTheHouse profile",
    weight: 8,
    role: "AVM/profile cross-check",
    roleZh: "AVM / 物业档案交叉比对",
    url: ({ address, suburb, state }) => `https://www.google.com/search?q=${encodeURIComponent(`${address} ${suburb} ${state} PropertyValue OnTheHouse`)}`,
  },
  {
    key: "viewHomely",
    name: "View / Homely portal evidence",
    weight: 6,
    role: "Secondary portal signal",
    roleZh: "第二层门户信号",
    url: ({ address, suburb, state }) => `https://www.google.com/search?q=${encodeURIComponent(`${address} ${suburb} ${state} View Homely sold`)}`,
  },
  {
    key: "rentalEvidence",
    name: "Rental portal evidence",
    weight: 6,
    role: "Rent and yield context",
    roleZh: "租金和收益率背景",
    url: ({ suburb, state, type }) => `https://www.realestate.com.au/rent/in-${encodeURIComponent(`${suburb} ${state}`)}/list-1?source=refinement&propertyTypes=${encodeURIComponent(type || "house")}`
  },
  {
    key: "localMarketReport",
    name: "Local market / suburb report",
    weight: 8,
    role: "Suburb trend context",
    roleZh: "区域走势背景",
    url: ({ suburb, state }) => `https://www.google.com/search?q=${encodeURIComponent(`${suburb} ${state} suburb property market report sold prices`)}`
  }
];

const byId = (id) => document.getElementById(id);

function getSelectedState() {
  return byId("property-state")?.value || "VIC";
}

function toTitleCase(value) {
  return String(value || "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function normalizeSuburbName(value) {
  const compact = String(value || "").toLowerCase().replace(/[^a-z]/g, "");
  if (/^oakl[a-z]*south$/.test(compact) || compact === "oakleysouth") return "Oakleigh South";
  if (/^oakl[a-z]*$/.test(compact) || compact === "oakley") return "Oakleigh";
  if (compact === "melnourne" || compact === "melbourn" || compact === "melbourne") return "Melbourne";
  return toTitleCase(
    String(value || "")
      .toLowerCase()
      .replace(/\boakley\b|\boaklrigh\b/g, "oakleigh")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function getEnteredSuburb() {
  return normalizeSuburbName(byId("suburb")?.value.trim() || "");
}

function explicitStateFromAddress(address) {
  return String(address || "").match(/\b(VIC|NSW|QLD|WA|SA|TAS|ACT|NT)\b/i)?.[1]?.toUpperCase() || "";
}

function buildEnteredAddress() {
  const streetAddress = byId("address").value.trim();
  const enteredSuburb = getEnteredSuburb();
  const inlineSuburb = suburbFromAddress(streetAddress);
  const addressState = explicitStateFromAddress(streetAddress);
  const state = addressState || getSelectedState();

  // 确定有效 suburb：地址中内嵌的 suburb 优先（更精确），其次下拉框
  // 注意：suburbFromAddress 对 "12 Joelson Av"（无 suburb）可能误将街道名当作 suburb
  // 所以取 inlineSuburb 优先；若地址没有内嵌 suburb 才 fallback 到 enteredSuburb
  let effectiveSuburb = "";
  if (inlineSuburb && !looksLikeStreetOnly(inlineSuburb)) {
    effectiveSuburb = inlineSuburb;
  } else if (enteredSuburb) {
    effectiveSuburb = enteredSuburb;
  }

  // 构建 canonical address
  const parts = [streetAddress];
  // 如果 effectiveSuburb 已经包含在 streetAddress 中（case-insensitive），不追加
  // 检查：streetAddress 是否以 suburb 结尾，或者包含 ", suburb" 或 " suburb,"
  const suburbInAddress = effectiveSuburb &&
    (streetAddress.toLowerCase().includes(", " + effectiveSuburb.toLowerCase()) ||
     streetAddress.toLowerCase().includes(" " + effectiveSuburb.toLowerCase() + ",") ||
     streetAddress.toLowerCase().endsWith(" " + effectiveSuburb.toLowerCase()));
  if (effectiveSuburb && !suburbInAddress) {
    parts.push(effectiveSuburb);
  }
  if (!addressState && state) parts.push(state);
  return {
    canonicalAddress: parts.filter(Boolean).join(", "),
    effectiveSuburb: effectiveSuburb
  };
}

function looksLikeStreetOnly(text) {
  const streetSuffixes = /\b(street|avenue|road|grove|drive|court|crescent|parade|place|lane|highway|boulevard|terrace|pde|rd|st|dr|crt|hwy|tce|wy|bvd|cl|ct|gdn|grn|gr|pkwy|pl|pt|sq|trc|close|circuit|gate|way|rise|view|vale|ridge)\b$/i;
  if (/^\d+$/.test(text.trim())) return true;
  if (streetSuffixes.test(text.trim())) return true;
  return false;
}

function suburbFromAddress(address) {
  const cleaned = String(address || "").replace(/\bVIC\b|\bNSW\b|\bQLD\b|\bWA\b|\bSA\b|\bTAS\b|\bACT\b|\bNT\b|\b\d{4}\b/gi, "");
  const parts = cleaned.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    const lastPart = parts[parts.length - 1];
    if (looksLikeStreetOnly(lastPart)) return "";
    return toTitleCase(lastPart);
  }
  const normalized = normalizeAddress(cleaned);
  const inlineSuburbMatch = normalized.match(
    /^(?:unit\s+\d+\s+)?(?:\d+\s*\/\s*)?\d+\s+.+?\s+(?:street|avenue|road|grove|drive|court|crescent|parade|place|lane|pde|rd|st|dr|crt|hwy|tce|wy|bvd|cl|ct|gdn|grn|gr|pkwy|pl|pt|sq|trc)\s+(.+)$/i
  );
  if (inlineSuburbMatch?.[1]) {
    const extracted = inlineSuburbMatch[1].trim();
    if (looksLikeStreetOnly(extracted)) return "";
    return toTitleCase(extracted);
  }
  // 当地址中没有逗号分隔时，不宜猜测 suburb（13 Joelson Av 无 suburb 时总是返回街道片段）
  // 只靠逗号分隔的最后部分来判断
  return "";
}
function stateFromAddress(address) {
  return explicitStateFromAddress(address) || getSelectedState();
}

function isAttachedOrStrataType(type) {
  return /townhouse|villa|unit|apartment/i.test(String(type || ""));
}

function hasUnitAddressPattern(address) {
  return /\bunit\b|\bapt\b|\bapartment\b|^\s*\d+\s*\/|,\s*\d+\s*\//i.test(String(address || ""));
}

function buildBuiltFormVerification(data = currentValuation) {
  if (data.builtFormVerification) return data.builtFormVerification;
  const currentForm = data.type || "Property";
  if (!isAttachedOrStrataType(currentForm) && !hasUnitAddressPattern(data.address)) {
    return {
      status: "standard",
      summary: "No current built-form conflict is indicated for this address.",
      summaryZh: "该地址未显示当前建筑形态冲突。",
      currentForm,
      currentFormZh: currentForm,
      legacyRisk: "No legacy single-dwelling conflict is flagged.",
      legacyRiskZh: "未标记旧独立屋记录冲突。",
      action: "Use the selected property type and recent same-type evidence.",
      actionZh: "按所选物业类型和近期同类型证据处理。"
    };
  }
  return {
    status: "current-form-priority",
    summary: `This property is being assessed as ${currentForm}. Older single-dwelling records should not be used as the valuation anchor.`,
    summaryZh: `该物业按 ${currentForm} 处理。旧的单一独立屋记录不应作为估值锚点。`,
    currentForm,
    currentFormZh: currentForm,
    legacyRisk: "Some public profiles may lag behind subdivision, redevelopment or new townhouse/unit completion.",
    legacyRiskZh: "部分公开物业档案可能滞后于 subdivision、重建或新建 townhouse/unit 完工状态。",
    action: "Prioritise current photos, title/plan of subdivision, owners corporation information and same-type comparable sales.",
    actionZh: "优先使用当前照片、产权/subdivision plan、业主委员会资料和同类型可比成交。"
  };
}

function normalizePropertyTypeForPortal(type) {
  const normalized = String(type || "house").toLowerCase();
  if (normalized.includes("apartment") || normalized.includes("unit")) return "unit-apartment";
  if (normalized.includes("townhouse")) return "townhouse";
  if (normalized.includes("villa")) return "villa";
  if (normalized.includes("land")) return "land";
  return "house";
}

function formatAddressForMap(address, suburb, state) {
  const signature = getAddressSignature(address);
  const street = signature.streetNumber && signature.streetName
    ? `${signature.streetNumber} ${toTitleCase(signature.streetName)}`
    : String(address || "").trim();
  return [street, normalizeSuburbName(suburb), state].filter(Boolean).join(", ");
}

function buildMarketCrosscheck(data = currentValuation) {
  const suburb = data.propertySuburb || suburbFromAddress(data.address) || getEnteredSuburb() || "Australia";
  const state = data.propertyState || stateFromAddress(data.address) || getSelectedState();
  const type = normalizePropertyTypeForPortal(data.type);
  const comparableCount = Array.isArray(data.comparables) ? data.comparables.length : 0;
  const pending = data.type === "Commercial" || data.confidence === "Pending";
  const formattedAddress = formatAddressForMap(data.address, suburb, state);
  const context = { address: data.address, formattedAddress, suburb, state, type };

  const sources = marketSourceGroups.map((source, index) => {
    const coreSource = index < 4;
    const status = pending
      ? "pending"
      : comparableCount >= 3 && coreSource
        ? "ready-to-verify"
        : "search-generated";
    const statusZh = pending
      ? "待开放"
      : comparableCount >= 3 && coreSource
        ? "可核对"
        : "已生成搜索";
    return {
      ...source,
      status,
      statusZh,
      url: source.url(context)
    };
  });

  const readyWeight = sources.reduce((sum, source) => {
    if (source.status === "ready-to-verify") return sum + source.weight;
    return sum;
  }, 0);
  const independentCount = sources.filter((source) => source.status !== "pending").length;
  const score = pending ? null : Math.min(100, readyWeight);
  const band = pending
    ? "Pending"
    : independentCount < 3
      ? "Low"
      : score >= 75
        ? "High"
        : score >= 60
          ? "Medium-High"
          : score >= 45
            ? "Medium"
            : "Low";
  const bandZh = {
    Pending: "待开放",
    Low: "低",
    Medium: "中",
    "Medium-High": "中高",
    High: "高"
  }[band] || band;

  return {
    score,
    band,
    bandZh,
    independentCount,
    sources,
    summary: pending
      ? "Commercial cross-check is a later module because income, lease and yield evidence need a separate model."
      : `Generated ${sources.length} public market checks for ${suburb} ${state}. Core portal evidence is weighted before lower-weight secondary sources.`,
    summaryZh: pending
      ? "商业地产 cross-check 会作为后续独立模块，因为收益、租约和 yield 需要单独模型。"
      : `已为 ${suburb} ${state} 生成 ${sources.length} 个公开市场来源检查。核心门户证据权重高于第二层来源。`
  };
}

function renderMarketCrosscheck(data = currentValuation) {
  const crosscheck = buildMarketCrosscheck(data);
  currentValuation.marketCrosscheck = crosscheck;
  const title = byId("market-crosscheck-title");
  const summary = byId("market-crosscheck-summary");
  const score = byId("market-crosscheck-score");
  const note = byId("market-crosscheck-note");
  const grid = byId("market-source-grid");
  if (!title || !summary || !score || !note || !grid) return;

  title.textContent = language === "zh" ? "市场来源交叉比对" : "Market source cross-check";
  summary.textContent = language === "zh" ? crosscheck.summaryZh : crosscheck.summary;
  score.textContent =
    crosscheck.score === null
      ? localizeValue(crosscheck.band)
      : `${crosscheck.score}/100 · ${localizeValue(crosscheck.band)}`;
  note.textContent = language === "zh"
    ? "公开门户数据属于第二层证据，需要和产权、council、政府规划资料交叉比对，不能直接当成权威来源。"
    : "Public portal data is secondary evidence and must be cross-checked against title, council and government records where available.";

  grid.innerHTML = "";
  crosscheck.sources.forEach((source) => {
    const card = document.createElement("article");
    card.className = "market-source-card";

    const name = document.createElement("strong");
    name.textContent = source.name;
    card.appendChild(name);

    const meta = document.createElement("span");
    meta.textContent = `${language === "zh" ? "权重" : "Weight"} ${source.weight} · ${language === "zh" ? source.roleZh : source.role}`;
    card.appendChild(meta);

    const status = document.createElement("span");
    status.textContent = `${language === "zh" ? "状态" : "Status"}: ${language === "zh" ? source.statusZh : source.status}`;
    card.appendChild(status);

    const link = document.createElement("a");
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = language === "zh" ? "打开公开检查链接" : "Open public check";
    card.appendChild(link);

    grid.appendChild(card);
  });
}

const uiText = {
  en: {
    toggle: "简体中文",
    selectors: {
      ".topbar .eyebrow": "Currently expanding across Melbourne and Victoria",
      ".topbar h1": "AusHomeValue",
      '[data-i18n="nav-opportunities"]': "Top Opportunity",
      '[data-i18n="nav-more"]': "More",
      '[data-i18n="nav-investor-watch"]': "Investor Watch",
      '[data-i18n="nav-research"]': "Research",
      '[data-i18n="nav-blog"]': "Suburb Research",
      '[data-i18n="nav-about"]': "About Us",
      '[data-i18n="nav-methodology"]': "Methodology",
      '[data-i18n="nav-contact"]': "Contact",
      '[data-i18n="nav-get-estimate"]': "Get estimate",

      ".search-copy .eyebrow": "Property Opportunity Intelligence",
      ".search-copy h2": "Estimate, evidence and insight — all in one place.",
      ".hero-note": "This estimate is based on publicly available market information, property characteristics and statistical analysis. For general information and research purposes only. Not a formal valuation, credit decision, legal, taxation or financial advice.",
      '[data-i18n="hero-banner"]': "Currently expanding across Melbourne and Victoria",
      '[data-i18n="hero-eyebrow"]': "Property Opportunity Intelligence",
      '[data-i18n="hero-heading"]': "Find better property investment opportunities across Victoria.",
      '[data-i18n="hero-image-title"]': "See the suburb, then study the evidence.",
      '[data-i18n="hero-image-copy"]': "Sales · Yield · Supply · Schools · Planning",
      '[data-i18n="hero-estimate-eyebrow"]': "Free first-layer estimate",
      '[data-i18n="hero-sub"]': "Compare recent sales, rental yield, supply, schools, planning signals and future opportunity before deciding where to research next.",
      '[data-i18n="hero-research-cta"]': "Research a suburb",
      '[data-i18n="hero-estimate-cta"]': "Estimate a property",
      '[data-i18n="visual-estimate-label"]': "Estimate",
      '[data-i18n="visual-estimate-value"]': "Value range",
      '[data-i18n="visual-future-label"]': "Future Score",
      '[data-i18n="visual-future-value"]': "Opportunity outlook",
      '[data-i18n="visual-planning-label"]': "Planning Signal",
      '[data-i18n="visual-planning-value"]': "Zone + overlay",
      '[data-i18n="funnel-free-step"]': "Step 1",
      '[data-i18n="funnel-free-title"]': "Free Estimate",
      '[data-i18n="funnel-free-copy"]': "A first-layer value range, confidence level and basic evidence summary.",
      '[data-i18n="funnel-report-step"]': "Step 2",
      '[data-i18n="funnel-report-title"]': "Full Valuation Report — AUD $3.99 one-time",
      '[data-i18n="funnel-report-copy"]': "Unlock comparable sales evidence, planning and zoning signals, Future Opportunity Outlook, key risks and data limitations for one property.",
      '[data-i18n="funnel-watch-step"]': "Step 3",
      '[data-i18n="funnel-watch-title"]': "Investor Watch — AUD $9.99/month",
      '[data-i18n="funnel-watch-copy"]': "Save suburbs and properties, track Future Opportunity Scores and monitor planning signals when new data is available.",
      '[data-i18n="product-difference-copy"]': "Top Opportunity helps you discover where to look. Investor Watch helps you keep watching what matters.",
      '[data-i18n="stat-sales"]': "sales records indexed",
      '[data-i18n="stat-schools"]': "schools mapped",
      '[data-i18n="stat-suburbs"]': "suburbs with sales coverage",
      '[data-i18n="stats-freshness"]': "Sales data updated weekly",
      '[data-i18n="report-preview-eyebrow"]': "What the AUD $3.99 report includes",
      '[data-i18n="report-preview-comps"]': "Comparable sales evidence and valuation range",
      '[data-i18n="report-preview-planning"]': "Planning, zoning and overlay signals where available",
      '[data-i18n="report-preview-outlook"]': "Future Opportunity Outlook, key risks and data limitations",
      '[data-i18n="report-preview-cta"]': "Preview the full report →",
      '[data-i18n="own-suburb-research"]': "Explore AusHomeValue Suburb Research →",
      '[data-i18n="own-rankings"]': "Explore AusHomeValue Rankings →",
      '[data-i18n="footer-brand"]': "AusHomeValue – Property Opportunity Intelligence.",
      '[data-i18n="footer-disclaimer-en"]': "This website provides general property information and research for educational purposes. Not financial advice, not a credit assessment, not a formal valuation. Always consult licensed professionals for legal, tax and lending decisions.",
      '[data-i18n="footer-disclaimer-zh"]': "本网站提供一般房产信息和研究，仅供教育参考。不构成财务建议、信贷评估或正式估值。法律、税务和贷款决策请咨询持牌专业人士。",
      '.search-box label[for="property-state"]': "Property location",
      '.search-box label[for="address"]': "Street address",
      "#start-valuation": "Get free estimate",
      ".mobile-value-card .eyebrow": "Estimated value",
      ".mobile-value-label": "Estimated value",
      ".mobile-midpoint-label": "Midpoint",
      ".mobile-confidence-label": "Confidence",
      "#mobile-report-cta": "Register free for enhanced summary",
      ".lead-panel .eyebrow": "Step 2 — Free registration",
      '[data-i18n="checkout-title"]': "Unlock Enhanced Summary",
      '[data-i18n="checkout-subtitle"]': "Register free to view this property's Future Score, key opportunities, key risks and sample comparable evidence. No payment is required for this step.",
      'label[for="lead-email"]': "Email",
      'label[for="lead-name"]': "Name",
      'label[for="lead-phone"]': "Phone optional",
      ".form-provider-note": "No payment is collected here. We securely store your registration so this property summary can be restored. We may record an approximate visitor region, but do not display your full IP address.",
      ".consent span": "You may contact me about this property report.",
      "#unlock-report": "Register Free to Unlock Enhanced Summary",  // price set conditionally in applyLanguage
      ".side-panel .panel:nth-of-type(2) h2": "Check Status",
      ".summary-main .eyebrow": "First-layer desktop valuation",
      ".value-band div:nth-child(1) span": "Estimated value",
      ".value-band div:nth-child(2) span": "Midpoint",
      ".value-band div:nth-child(3) span": "Confidence",
      ".summary-card h3": "Why this estimate?",
      ".grid-two .metric-card:nth-child(1) span": "Fast starting point",
      ".grid-two .metric-card:nth-child(1) strong": "Address in, estimate out",
      ".grid-two .metric-card:nth-child(1) p": "Start with a quick estimate, then unlock the detailed report when you are ready.",
      ".grid-two .metric-card:nth-child(2) span": "Clear next steps",
      ".grid-two .metric-card:nth-child(2) strong": "Know what to check",
      ".grid-two .metric-card:nth-child(2) p": "The report highlights useful follow-up items such as title, planning and condition evidence.",
      ".loan-panel .eyebrow": "Loan / LVR scenario",
      ".loan-panel h2": "How much could be borrowed against this value?",
      ".loan-grid div:nth-child(1) span": "Selected LVR",
      ".loan-grid div:nth-child(2) span": "Indicative max loan",
      ".loan-grid div:nth-child(3) span": "Required equity before costs",
      ".loan-disclaimer": "Indicative only. This is not a loan approval, credit assessment or personal financial advice. Actual borrowing capacity depends on lender policy, income, expenses and full application assessment.",
      "#comparables h2": "Key Comparables",
      ".detail-trigger.ghost": "View adjustments",
      "#locked-strip strong": "Full comparable adjustments are locked.",
      "#locked-strip span": "Create a free account to view all sales evidence and adjustment notes.",
      ".location-grid .detail-panel:nth-child(1) h2": "Micro-location",
      ".fundamentals-grid .detail-panel:nth-child(1) h2": "Suburb Fundamentals",
      ".fundamentals-grid .detail-panel:nth-child(2) h2": "Planning & Potential",
      "#uploads .eyebrow": "Improve accuracy",
      "#uploads h2": "Upload evidence to strengthen the report.",
      "#uploads p:not(.eyebrow):not(.pdf-note)": "Title, Section 32, current photos and inspection notes will be reviewed as part of the evidence assessment.",
      ".pdf-note": "Files are used only for the requested property evidence review and related support—not to enrol you in marketing. Remove unnecessary personal details and only upload material you are authorised to share.",
      "#upload-evidence": "Upload evidence",
      "#download-pdf": "Download PDF",
      "#evidence-review h3": "Evidence review applied",
      "#evidence-revision-note": "Evidence received and logged for review. Download the report to see the evidence summary.",
      "#investor .eyebrow": "Investor Hub",
      "#investor h2": "Explore property-backed investment themes.",
      "#investor p:not(.eyebrow)": "General information only. Specific private opportunities require investor profile, eligibility review and compliance approval.",
      "#investor-lock strong": "Investor Hub details are locked.",
      "#investor-lock span": "Register to view investor education, profile questions and gated opportunity workflow.",
      "#about .eyebrow": "About Us",
      "#about h2": "Property research, finance thinking and practical investor support.",
      "#about .about-copy p:nth-of-type(2)": "AusHomeValue is a property opportunity intelligence platform purpose-built for evidence-based property research. We combine public sales records, geospatial clues and structured valuation logic to help buyers, sellers and investors understand what a property is worth — and why.",
      "#about .about-copy p:nth-of-type(3)": "Our bilingual platform connects Australia and China, helping clients navigate Australian property opportunities through local market evidence combined with cross-border wealth management experience.",
      "#about .about-copy p:nth-of-type(4)": "The team is led by finance and property professionals with over 25 years of experience across banking, insurance, private equity, real estate funds, wealth management, risk control and asset allocation for institutional and high-net-worth clients.",
      "#about .about-card h3": "Professional background",
      "#about .about-card li:nth-child(1)": "Master's Degree in Accounting, Private Banker Certificate and intermediate accountant qualification.",
      "#about .about-card li:nth-child(2)": "Experience across banking, insurance, private funds, investment management, real estate funds and wealth management.",
      "#about .about-card li:nth-child(3)": "Specialised in customised financial products, real estate project investment and HNW asset allocation.",
      "#about .about-card li:nth-child(4)": "Track record includes work connected to approximately AUD 5 billion in assets under management.",
      "#contact .eyebrow": "Contact Us",
      "#contact h2": "Have a property, finance or investment question?",
      "#contact > div:first-child p:not(.eyebrow)": "Send the address and your question by email, or scan the QR code to connect with us. We can review the case and tell you what evidence is still missing.",
      "#contact .contact-email": "info@aushomevalue.com.au",
      "#contact .qr-card strong": "WeChat / QR code",
      "#contact .qr-card p": "Tap to enlarge, then long press the QR code to scan or save.",
      "#contact .qr-card .qr-open-link": "Open QR image",
      "#qr-modal .eyebrow": "WeChat QR code",
      "#qr-modal h2": "Long press the QR code to scan or save.",
      "#qr-modal .qr-open-link": "Open original image",
      "#qr-close": "Close",
      ".modal-content .eyebrow": "Full report locked",
      "#modal-register": "Register to unlock",
      "#modal-close": "Not now",
      ".modal-content p:not(.eyebrow)": "Register to unlock comparable adjustments, suburb fundamentals, micro-location evidence and planning checks. Optional marketing consent is not required.",
      "#manual-data-modal .eyebrow": "Manual evidence",
      "#manual-data-modal h2": "Add extra property notes.",
      "#manual-data-modal p:not(.eyebrow)": "Add title, planning, condition, street, rental or inspection notes. These notes will be included in the evidence review and PDF report.",
      "#manual-data-save": "Apply notes",
      "#manual-data-close": "Cancel",
      "#report-guide .eyebrow": "Report unlocked",
      "#report-guide h3": "Your detail report is ready below.",
      "#report-guide > p:not(.eyebrow)": "Start with comparable sales, then check micro-location, suburb fundamentals and planning potential.",
      ".report-guide-links a:nth-child(1)": "Comparables",
      ".report-guide-links a:nth-child(2)": "Location",
      ".report-guide-links a:nth-child(3)": "PDF / evidence",
      "#report-guide-modal .eyebrow": "Report unlocked",
      "#report-guide-modal h2": "Your detailed report sections are ready.",
      "#report-guide-modal p:not(.eyebrow)": "On mobile, start with the comparable sales table, then micro-location, suburb fundamentals and planning potential.",
      "#guide-comparables": "View report details",
      "#guide-location": "View location checks",
      "#guide-close": "Stay here",
      "#pdf-requirements-modal .eyebrow": "PDF download requirement",
      "#pdf-requirements-modal h2": "A phone number is required for PDF support.",
      "#pdf-requirements-modal p:not(.eyebrow)": "Please add your phone number before downloading the PDF. Optional marketing consent is not required.",
      "#pdf-fill-details": "Fill phone details",
      "#pdf-close": "Not now",
      '[data-i18n="research-eyebrow"]': "Research",
      '[data-i18n="research-heading"]': "Market intelligence for Melbourne property.",
      '[data-i18n="research-sub"]': "AusHomeValue suburb analysis alongside selected Australian market and government research.",
      '[data-i18n="opp-preview-eyebrow"]': "Ranked Opportunities",
      '[data-i18n="opp-preview-heading"]': "Discover Victoria's top investment opportunities.",
      '[data-i18n="opp-preview-sub"]': "Data-driven rankings across growth, value, rental yield and school zones. Sales inputs are refreshed weekly.",
      '[data-i18n="opp-preview-cta"]': "View full ranking →",
      '[data-i18n="research-card1-title"]': "Market Reports",
      '[data-i18n="research-card1-desc"]': "Melbourne Property Outlook, Housing Supply, Migration Impact and more.",
      '[data-i18n="research-card2-title"]': "Suburb Research",
      '[data-i18n="research-card2-desc"]': "Deep dives into individual suburbs — demographics, schools, growth drivers.",
      '[data-i18n="research-card3-title"]': "Investment Guides",
      '[data-i18n="research-card3-desc"]': "House vs Apartment, Growth vs Cashflow, SMSF, First Investment Property.",
      '[data-i18n="research-card4-title"]': "Rankings",
      '[data-i18n="research-card4-desc"]': "Top Growth Suburbs, Top School Zones, Top Yield Suburbs, Best Value.",
      '[data-i18n="investor-card-title"]': "Explore Investment Themes",
      '[data-i18n="investor-card-desc"]': "Private credit, development finance and income property — learn how property-backed investing works.",
      '[data-i18n="investor-eyebrow"]': "Explore Investment Themes",
      '[data-i18n="investor-heading"]': "Property-backed investment directions.",
      '[data-i18n="investor-sub"]': "General information only. Specific private opportunities require investor profile, eligibility review and compliance approval.",
      '[data-i18n="coming-soon"]': "Coming soon",
      '[data-i18n="opp-eyebrow"]': "Top Opportunities BETA",
      '[data-i18n="opp-heading"]': "Investment opportunities ranked by data.",
      '[data-i18n="opp-sub"]': "Beta tool — scored across undervaluation, school quality, growth potential and cash flow. Refine by strategy, budget and property type.",
      '[data-i18n="opp-placeholder"]': "Adjust filters and click \"Search opportunities\" to see ranked results.",
      '[data-i18n="opp-filter-strategy"]': "Strategy",
      '[data-i18n="opp-filter-type"]': "Property type",
      '[data-i18n="opp-filter-min"]': "Min price",
      '[data-i18n="opp-filter-max"]': "Max price",
      '[data-i18n="opp-search-btn"]': "Search opportunities",
      '[data-i18n="investor-watch-eyebrow"]': "Investor Watch",
      '[data-i18n="investor-watch-heading"]': "Track better buying opportunities beyond one valuation.",
      '[data-i18n="investor-watch-sub"]': "For buyers and investors who want to monitor opportunities beyond one property.",
      '[data-i18n="investor-watch-price-label"]': "Investor Watch",
      '[data-i18n="investor-watch-price"]': "AUD $9.99/month",
      '[data-i18n="investor-watch-price-copy"]': "For ongoing monitoring across saved suburbs and properties.",
      '[data-i18n="investor-watch-full-report-label"]': "Full Valuation Report",
      '[data-i18n="investor-watch-full-report-price"]': "AUD $3.99 one-time",
      '[data-i18n="investor-watch-full-report-copy"]': "For one property: valuation evidence, planning signals and future outlook.",
      '[data-i18n="investor-watch-feature-1"]': "Save suburbs and properties to a watchlist",
      '[data-i18n="investor-watch-feature-2"]': "Track Future Opportunity Scores",
      '[data-i18n="investor-watch-feature-3"]': "Monitor zoning and overlay signals when new data is available",
      '[data-i18n="investor-watch-feature-4"]': "Compare multiple properties before buying",
      '[data-i18n="investor-watch-coming-soon"]': "Open Investor Watch — Free Preview",
      '[data-i18n="investor-watch-billing-note"]': "Subscription billing is not active during the free preview.",
      '[data-i18n="investor-watch-note"]': "Free preview. No payment setup required.",
      '[data-i18n="methodology-eyebrow"]': "Methodology",
      '[data-i18n="methodology-heading"]': "How AusHomeValue builds a practical buying view.",
      '[data-i18n="methodology-card1-title"]': "Valuation evidence",
      '[data-i18n="methodology-card1-copy"]': "We start with comparable sales, property type, suburb context and confidence checks.",
      '[data-i18n="methodology-card2-title"]': "Opportunity signals",
      '[data-i18n="methodology-card2-copy"]': "We combine suburb fundamentals, Future Opportunity Scores and market evidence into a directional view.",
      '[data-i18n="methodology-card3-title"]': "Planning signals",
      '[data-i18n="methodology-card3-copy"]': "We surface zoning and overlay signals where available, with limitations clearly stated.",
      '[data-i18n="methodology-note"]': "General information only. Not financial advice, not a formal valuation and not development approval advice."
    }
  },
  zh: {
    toggle: "English",
    selectors: {
      ".topbar .eyebrow": "当前覆盖墨尔本和维多利亚州",
      ".topbar h1": "AusHomeValue",
      '[data-i18n="nav-opportunities"]': "机会榜单",
      '[data-i18n="nav-more"]': "更多",
      '[data-i18n="nav-investor-watch"]': "机会监控",
      '[data-i18n="nav-research"]': "研究",
      '[data-i18n="nav-blog"]': "区域研究",
      '[data-i18n="nav-about"]': "关于我们",
      '[data-i18n="nav-methodology"]': "方法说明",
      '[data-i18n="nav-contact"]': "联系",
      '[data-i18n="nav-get-estimate"]': "开始估值",

      ".search-copy .eyebrow": "澳洲房产机会情报",
      ".search-copy h2": "估值、证据、洞见 — 一站集成。",
      ".hero-note": "初步估值仅供参考。结果基于公开资料、可比市场证据和客户补充资料，不构成正式估值、贷款批准或个人金融建议。",
      '[data-i18n="hero-banner"]': "当前覆盖墨尔本和维多利亚州",
      '[data-i18n="hero-eyebrow"]': "澳洲房产机会情报",
      '[data-i18n="hero-heading"]': "寻找维州更值得研究的房产投资机会。",
      '[data-i18n="hero-image-title"]': "先看区域，再研究证据。",
      '[data-i18n="hero-image-copy"]': "成交 · 收益率 · 供应 · 学校 · 规划",
      '[data-i18n="hero-estimate-eyebrow"]': "免费估值（首层）",
      '[data-i18n="hero-sub"]': "比较近期成交、租金收益、供需、学校、规划信号和未来机会，再决定哪里值得深入研究。",
      '[data-i18n="hero-research-cta"]': "研究一个区域",
      '[data-i18n="hero-estimate-cta"]': "估算一套房产",
      '[data-i18n="visual-estimate-label"]': "估值",
      '[data-i18n="visual-estimate-value"]': "价格区间",
      '[data-i18n="visual-future-label"]': "未来机会评分",
      '[data-i18n="visual-future-value"]': "机会展望",
      '[data-i18n="visual-planning-label"]': "规划信号",
      '[data-i18n="visual-planning-value"]': "分区与规划覆盖",
      '[data-i18n="funnel-free-step"]': "第一层",
      '[data-i18n="funnel-free-title"]': "免费估值",
      '[data-i18n="funnel-free-copy"]': "先查看初步估值区间、置信度和基础证据摘要。",
      '[data-i18n="funnel-report-step"]': "第二层",
      '[data-i18n="funnel-report-title"]': "完整估值报告 — AUD $3.99 一次性",
      '[data-i18n="funnel-report-copy"]': "解锁这一套房的可比成交证据、规划与分区信号、未来机会展望、关键风险和数据限制。",
      '[data-i18n="funnel-watch-step"]': "第三层",
      '[data-i18n="funnel-watch-title"]': "Investor Watch — AUD $9.99/月",
      '[data-i18n="funnel-watch-copy"]': "收藏区域和房产，在有新数据时跟踪未来机会评分与规划信号变化。",
      '[data-i18n="product-difference-copy"]': "机会榜单帮你发现该看哪里；机会监控帮你持续跟踪关心的区域和房产。",
      '[data-i18n="stat-sales"]': "条成交记录已收录",
      '[data-i18n="stat-schools"]': "所学校已标注",
      '[data-i18n="stat-suburbs"]': "个区域有成交数据",
      '[data-i18n="stats-freshness"]': "成交数据每周更新",
      '[data-i18n="report-preview-eyebrow"]': "AUD $3.99 完整报告包含什么",
      '[data-i18n="report-preview-comps"]': "可比成交证据与估值区间",
      '[data-i18n="report-preview-planning"]': "数据可用时提供规划、分区与覆盖信号",
      '[data-i18n="report-preview-outlook"]': "未来机会展望、关键风险与数据限制",
      '[data-i18n="report-preview-cta"]': "预览完整报告 →",
      '[data-i18n="own-suburb-research"]': "查看 AusHomeValue 区域研究 →",
      '[data-i18n="own-rankings"]': "查看 AusHomeValue 排行榜 →",
      '[data-i18n="footer-brand"]': "AusHomeValue – 房产机会情报。",
      '[data-i18n="footer-disclaimer-en"]': "This website provides general property information and research for educational purposes. Not financial advice, not a credit assessment, not a formal valuation. Always consult licensed professionals for legal, tax and lending decisions.",
      '[data-i18n="footer-disclaimer-zh"]': "本网站提供一般房产信息和研究，仅供教育参考。不构成财务建议、信贷评估或正式估值。法律、税务和贷款决策请咨询持牌专业人士。",
      '.search-box label[for="property-state"]': "房产所在地区",
      '.search-box label[for="address"]': "街道地址",
      "#start-valuation": "获取免费估值",
      ".mobile-value-card .eyebrow": "估值结果",
      ".mobile-value-label": "估值区间",
      ".mobile-midpoint-label": "估值中点",
      ".mobile-confidence-label": "置信度",
      "#mobile-report-cta": "免费注册查看增强摘要",
      ".lead-panel .eyebrow": "第二层 — 免费注册",
      '[data-i18n="checkout-title"]': "解锁增强摘要",
      '[data-i18n="checkout-subtitle"]': "免费注册即可查看这套房产的 Future Score、关键机会、主要风险和样本可比证据。本步骤无需付款。",
      'label[for="lead-email"]': "邮箱",
      'label[for="lead-name"]': "姓名",
      'label[for="lead-phone"]': "电话 选填",
      ".form-provider-note": "这里不会收款。我们会安全保存注册信息，以便恢复这份房产摘要。系统可能记录大致访问地区，但不会在后台显示你的完整 IP 地址。",
      ".consent span": "我同意你可以就这份房产报告联系我。",
      "#unlock-report": "免费注册解锁增强摘要",  // price set conditionally in applyLanguage
      ".side-panel .panel:nth-of-type(2) h2": "检查状态",
      ".side-panel .panel:nth-of-type(3) h2": "手工上传",
      ".summary-main .eyebrow": "第一层桌面估值",
      ".value-band div:nth-child(1) span": "估值区间",
      ".value-band div:nth-child(2) span": "估值中点",
      ".value-band div:nth-child(3) span": "置信度",
      ".summary-card h3": "为什么是这个估值？",
      ".grid-two .metric-card:nth-child(1) span": "快速起点",
      ".grid-two .metric-card:nth-child(1) strong": "输入地址，获得估值",
      ".grid-two .metric-card:nth-child(1) p": "先获得一个快速估值，需要时再解锁详细报告。",
      ".grid-two .metric-card:nth-child(2) span": "清晰下一步",
      ".grid-two .metric-card:nth-child(2) strong": "知道还要检查什么",
      ".grid-two .metric-card:nth-child(2) p": "报告会提示产权、规划、房况等有助于进一步确认的资料。",
      ".loan-panel .eyebrow": "贷款 / LVR 情景",
      ".loan-panel h2": "按这个估值大概可以借多少？",
      ".loan-grid div:nth-child(1) span": "选择 LVR",
      ".loan-grid div:nth-child(2) span": "指示性最高贷款额",
      ".loan-grid div:nth-child(3) span": "不含费用所需自有资金",
      ".loan-disclaimer": "仅为指示性 LVR 情景，不是贷款批准、信贷评估或个人金融建议。实际借款能力取决于贷款机构政策、收入、支出、信用记录和完整申请评估。",
      "#comparables h2": "关键可比成交",
      ".detail-trigger.ghost": "查看调整项",
      "#locked-strip strong": "完整可比成交调整已锁定。",
      "#locked-strip span": "创建免费账户后可查看所有成交证据和调整说明。",
      ".location-grid .detail-panel:nth-child(1) h2": "微位置",
      ".fundamentals-grid .detail-panel:nth-child(1) h2": "区域基本面",
      ".fundamentals-grid .detail-panel:nth-child(2) h2": "规划与潜力",
      "#uploads .eyebrow": "提高准确度",
      "#uploads h2": "上传资料以增强报告完整性。",
      "#uploads p:not(.eyebrow):not(.pdf-note)": "产权文件、Section 32、当前照片和检查记录会进入报告的证据审查部分。",
      ".pdf-note": "下载 PDF 需要填写电话并授权联系。",
      "#upload-evidence": "上传资料",
      "#download-pdf": "下载 PDF",
      "#evidence-review h3": "已应用资料复核",
      "#evidence-revision-note": "系统已根据上传资料修正估值。下载报告可查看资料复核摘要。",
      "#investor .eyebrow": "投资中心",
      "#investor h2": "探索地产支持型投资主题。",
      "#investor p:not(.eyebrow)": "仅提供一般信息。具体私募机会需要投资人画像、资格审核和合规批准。",
      "#investor-lock strong": "投资中心详情已锁定。",
      "#investor-lock span": "注册后可查看投资教育、投资人画像问题和机会访问流程。",
      "#about .eyebrow": "关于我们",
      "#about h2": "让房产研究、投资理财和金融判断更清楚、更结构、更有帮助。",
      "#about .about-copy p:nth-of-type(2)": "AusHomeValue 是一个数据驱动的房产机会情报平台。我们基于公开成交记录、地理空间线索和结构化估值逻辑，帮助买家、卖家和投资人理解一处房产的价值 — 以及为什么值这个价。",
      "#about .about-copy p:nth-of-type(3)": "我们的双语平台连接中澳两地，结合本地市场证据与跨境财富管理经验，帮助客户更清晰地把握澳洲房产机会。",
      "#about .about-copy p:nth-of-type(4)": "团队由具备金融和地产背景的专业人士带领，拥有超过 25 年银行、保险、私募股权、地产基金、财富管理、风险控制和高净值客户资产配置经验。",
      "#about .about-card h3": "专业背景",
      "#about .about-card li:nth-child(1)": "会计硕士，持有私人银行相关证书及中级会计师资质。",
      "#about .about-card li:nth-child(2)": "曾在银行、保险、私募基金、投资管理、地产基金和财富管理领域积累实践经验。",
      "#about .about-card li:nth-child(3)": "专长包括机构及高净值客户定制化金融产品、地产项目投资和资产配置。",
      "#about .about-card li:nth-child(4)": "过往工作涉及的资产管理规模约 50 亿澳元。",
      "#contact .eyebrow": "联系我们",
      "#contact h2": "有房产、贷款或投资问题？",
      "#contact > div:first-child p:not(.eyebrow)": "把地址和你的问题发到邮箱，或扫描二维码联系我们。我们可以先看这个案例，并告诉你还缺哪些资料。",
      "#contact .contact-email": "info@aushomevalue.com.au",
      "#contact .qr-card strong": "微信 / 二维码",
      "#contact .qr-card p": "点击放大后，长按二维码识别或保存。",
      "#contact .qr-card .qr-open-link": "打开二维码原图",
      "#qr-modal .eyebrow": "微信二维码",
      "#qr-modal h2": "长按二维码识别或保存。",
      "#qr-modal .qr-open-link": "打开原图",
      "#qr-close": "关闭",
      ".modal-content .eyebrow": "完整报告已锁定",
      "#modal-register": "注册解锁",
      "#modal-close": "暂不",
      ".modal-content p:not(.eyebrow)": "注册后可查看可比成交调整、区域基本面、微位置证据和规划检查。下载 PDF 需要填写电话并授权联系。",
      "#manual-data-modal .eyebrow": "手工资料",
      "#manual-data-modal h2": "补充物业资料。",
      "#manual-data-modal p:not(.eyebrow)": "可以填写产权、规划、房况、街道、租金或检查记录。这些内容会进入资料复核和 PDF 报告。",
      "#manual-data-save": "应用资料",
      "#manual-data-close": "取消",
      "#report-guide .eyebrow": "报告已解锁",
      "#report-guide h3": "详细报告已经在下面开放。",
      "#report-guide > p:not(.eyebrow)": "建议先看可比成交，再看微位置、区域基本面和规划潜力。",
      ".report-guide-links a:nth-child(1)": "可比成交",
      ".report-guide-links a:nth-child(2)": "位置分析",
      ".report-guide-links a:nth-child(3)": "PDF / 补充资料",
      "#report-guide-modal .eyebrow": "报告已解锁",
      "#report-guide-modal h2": "详细报告板块已经开放。",
      "#report-guide-modal p:not(.eyebrow)": "手机端建议先看可比成交表，再看微位置、区域基本面和规划潜力。",
      "#guide-comparables": "查看报告详情",
      "#guide-location": "查看位置检查",
      "#guide-close": "留在这里",
      "#pdf-requirements-modal .eyebrow": "PDF 下载要求",
      "#pdf-requirements-modal h2": "PDF 支持需要填写电话号码。",
      "#pdf-requirements-modal p:not(.eyebrow)": "请先补充电话号码。可选营销同意不是下载报告的条件。",
      "#pdf-fill-details": "去填写电话",
      "#pdf-close": "暂不",
      '[data-i18n="research-eyebrow"]': "研究",
      '[data-i18n="research-heading"]': "墨尔本房产市场情报。",
      '[data-i18n="research-sub"]': "AusHomeValue 区域分析，并结合精选的澳洲市场与政府研究资料。",
      '[data-i18n="opp-preview-eyebrow"]': "投资机会排名",
      '[data-i18n="opp-preview-heading"]': "发现维州值得进一步研究的投资机会。",
      '[data-i18n="opp-preview-sub"]': "从增长、价值、租金收益和学校等角度展示相对排名；成交数据每周更新。",
      '[data-i18n="opp-preview-cta"]': "查看完整排名 →",
      ".opp-preview-card:nth-child(1) h3": "📈 增长排名",
      ".opp-preview-card:nth-child(1) .opp-preview-desc": "结合价格趋势、学校、收益和空置情况。",
      ".opp-preview-card:nth-child(2) h3": "💎 价值排名",
      ".opp-preview-card:nth-child(2) .opp-preview-desc": "寻找价格相对可负担且具备上行空间的区域。",
      ".opp-preview-card:nth-child(3) h3": "💰 收益排名",
      ".opp-preview-card:nth-child(3) .opp-preview-desc": "关注现金流与租金回报。",
      ".opp-preview-card:nth-child(4) h3": "🏫 学校排名",
      ".opp-preview-card:nth-child(4) .opp-preview-desc": "比较学校资源相对较强的区域。",
      '[data-i18n="research-card1-title"]': "市场报告",
      '[data-i18n="research-card1-desc"]': "墨尔本房市展望、住房供应、移民影响等。",
      '[data-i18n="research-card2-title"]': "区域研究",
      '[data-i18n="research-card2-desc"]': "深入单个区域分析 — 人口、学校、增长动力。",
      '[data-i18n="research-card3-title"]': "投资指南",
      '[data-i18n="research-card3-desc"]': "独立屋 vs 公寓、增长 vs 现金流、SMSF、首套投资房。",
      '[data-i18n="research-card4-title"]': "排行榜",
      '[data-i18n="research-card4-desc"]': "增长最快区域、优质学区、最高收益率、最佳价值。",
      '[data-i18n="investor-card-title"]': "探索投资主题",
      '[data-i18n="investor-card-desc"]': "私域信用、开发融资、收益型地产 — 了解房产抵押投资如何运作。",
      '[data-i18n="investor-eyebrow"]': "探索投资主题",
      '[data-i18n="investor-heading"]': "房产抵押投资方向。",
      '[data-i18n="investor-sub"]': "仅供参考。具体私人投资机会需要投资者简介、资格审查和合规审批。",
      '[data-i18n="coming-soon"]': "即将推出",
      '[data-i18n="opp-eyebrow"]': "最佳机会 BETA",
      '[data-i18n="opp-heading"]': "数据驱动的投资机会排名。",
      '[data-i18n="opp-sub"]': "Beta 工具 — 基于低估程度、学区质量、增长潜力和现金流评分。可按策略、预算和房产类型筛选。",
      '[data-i18n="opp-placeholder"]': '调整筛选条件后点击“搜索机会”查看排名结果。',
      '[data-i18n="opp-filter-strategy"]': "策略",
      '[data-i18n="opp-filter-type"]': "房产类型",
      '[data-i18n="opp-filter-min"]': "最低价格",
      '[data-i18n="opp-filter-max"]': "最高价格",
      '[data-i18n="opp-search-btn"]': "搜索机会",
      '[data-i18n="investor-watch-eyebrow"]': "Investor Watch",
      '[data-i18n="investor-watch-heading"]': "不只看一套房，持续追踪更好的买入机会。",
      '[data-i18n="investor-watch-sub"]': "适合想持续观察市场机会、比较多个区域和多套房产的买家与投资者。",
      '[data-i18n="investor-watch-price-label"]': "Investor Watch",
      '[data-i18n="investor-watch-price"]': "AUD $9.99/月",
      '[data-i18n="investor-watch-price-copy"]': "用于持续监控收藏区域和房产。",
      '[data-i18n="investor-watch-full-report-label"]': "完整估值报告",
      '[data-i18n="investor-watch-full-report-price"]': "AUD $3.99 一次性",
      '[data-i18n="investor-watch-full-report-copy"]': "用于一套房：估值证据、规划信号和未来机会展望。",
      '[data-i18n="investor-watch-feature-1"]': "收藏区域和房产到观察清单",
      '[data-i18n="investor-watch-feature-2"]': "跟踪 Future Opportunity Score",
      '[data-i18n="investor-watch-feature-3"]': "有新数据时监控分区和 Overlay 信号",
      '[data-i18n="investor-watch-feature-4"]': "买房前对比多套房产",
      '[data-i18n="investor-watch-coming-soon"]': "打开 Investor Watch — 免费预览",
      '[data-i18n="investor-watch-billing-note"]': "免费预览期间不会扣费。",
      '[data-i18n="investor-watch-note"]': "免费预览，无需设置付款。",
      '[data-i18n="methodology-eyebrow"]': "方法说明",
      '[data-i18n="methodology-heading"]': "AusHomeValue 如何形成实用的买房判断视图。",
      '[data-i18n="methodology-card1-title"]': "估值证据",
      '[data-i18n="methodology-card1-copy"]': "我们先看可比成交、房产类型、区域背景和置信度检查。",
      '[data-i18n="methodology-card2-title"]': "机会信号",
      '[data-i18n="methodology-card2-copy"]': "我们结合区域基本面、Future Opportunity Score 和市场证据，形成方向性判断。",
      '[data-i18n="methodology-card3-title"]': "规划信号",
      '[data-i18n="methodology-card3-copy"]': "在数据可用时，我们展示分区和 Overlay 信号，并明确说明限制。",
      '[data-i18n="methodology-note"]': "仅供一般信息参考。不构成财务建议、正式估值或开发审批建议。"
    }
  }
};

const labelSets = {
  en: {
    checkItems: ["Portal cross-check", "Recent sales scan", "Suburb fundamentals", "Micro-location review", "Title confirmation", "Current condition"],
    tableHeaders: ["Address", "Sale", "Date", "Land", "Config", "Similarity"],
    factLabels: ["Street rank", "Street type", "Amenity access", "Parking pressure", "Land source", "Granny flat potential", "Approval certainty"],
    chips: ["House", "Vacant land", "Townhouse", "Villa", "Unit", "Apartment", "Commercial"],
    investorButtons: ["Private credit", "Development finance", "Income property"],
    investorDetail: {
      headings: ["Investor profile", "Gated access"],
      lists: [
        ["Investment purpose and preferred strategy", "Budget / intended allocation range", "Risk tolerance and investment horizon", "Wholesale or sophisticated investor status"],
        ["Registered users see education and market themes", "Profile completed users can request opportunity summaries", "Eligible investors may access IM / DD materials after review"]
      ]
    }
  },
  zh: {
    checkItems: ["门户数据交叉检查", "近期成交扫描", "区域基本面", "微位置检查", "产权确认", "当前房况"],
    tableHeaders: ["地址", "成交价", "日期", "土地", "房型", "相似度"],
    factLabels: ["街道排名", "街道类型", "便利性", "停车压力", "土地来源", "奶奶房潜力", "批准确定性"],
    chips: ["独立屋", "空地", "联排", "别墅", "单元房", "公寓", "商业地产"],
    investorButtons: ["地产私募债", "开发融资", "收益型地产"],
    investorDetail: {
      headings: ["投资人画像", "权限访问"],
      lists: [
        ["投资目的和偏好策略", "预算 / 计划配置金额", "风险偏好和投资期限", "Wholesale 或 Sophisticated investor 状态"],
        ["注册用户可看投资教育和市场主题", "完成画像后可申请机会摘要", "通过资格审核后可查看 IM / DD 材料"]
      ]
    }
  }
};

const investorThemes = {
  en: {
    privateCredit: {
      title: "Private credit",
      copy: "Property-backed private credit focuses on short-term lending secured by real estate. The first review usually looks at valuation buffer, LVR, borrower exit strategy and security position.",
      points: [
        "Indicative LVR, valuation range and downside buffer",
        "Security ranking, repayment source and loan term",
        "Borrower background, project status and documents still required"
      ],
      consult: "For a specific case, scan the QR code below or email info@aushomevalue.com.au."
    },
    developmentFinance: {
      title: "Development finance",
      copy: "Development finance is assessed through land value, planning status, build cost, presales or exit evidence, and the practical timing risk of the project.",
      points: [
        "Site value, planning pathway and approval uncertainty",
        "Build budget, contingency and delivery timeline",
        "Exit plan through sale, refinance or retained income"
      ],
      consult: "For a project review, scan the QR code below or email info@aushomevalue.com.au."
    },
    incomeProperty: {
      title: "Income property",
      copy: "Income property review connects valuation with rent, occupancy, yield, debt capacity and tenant quality, so the investor can compare return against risk.",
      points: [
        "Current rent, likely rent and vacancy risk",
        "Yield, operating costs and interest-rate sensitivity",
        "Tenant profile, lease terms and refinance options"
      ],
      consult: "For an income-property discussion, scan the QR code below or email info@aushomevalue.com.au."
    }
  },
  zh: {
    privateCredit: {
      title: "地产私募债",
      copy: "地产私募债主要看是否有房产作为抵押、估值安全边际、LVR、借款人的退出方式，以及抵押权顺位是否清楚。",
      points: ["指示性 LVR、估值区间和下行缓冲", "抵押顺位、还款来源和借款期限", "借款人背景、项目状态和仍需补充的文件"],
      consult: "具体项目可以扫描下方二维码咨询，或发邮件到 info@aushomevalue.com.au。"
    },
    developmentFinance: {
      title: "开发融资",
      copy: "开发融资会结合土地价值、规划状态、建筑成本、预售或退出证据，以及项目时间风险一起判断。",
      points: ["地块价值、规划路径和审批不确定性", "建筑预算、预备金和交付时间", "通过出售、再融资或持有出租退出"],
      consult: "开发项目可以扫描下方二维码咨询，或发邮件到 info@aushomevalue.com.au。"
    },
    incomeProperty: {
      title: "收益型地产",
      copy: "收益型地产会把估值和租金、空置率、收益率、贷款能力、租客质量连接起来，帮助投资人比较收益和风险。",
      points: ["当前租金、潜在租金和空置风险", "收益率、运营成本和利率敏感度", "租客情况、租约条款和再融资选项"],
      consult: "收益型地产可以扫描下方二维码咨询，或发邮件到 info@aushomevalue.com.au。"
    }
  }
};

const evidenceTypes = {
  section32: {
    label: "Section 32 / vendor statement",
    labelZh: "Section 32 / 售房声明",
    pattern: /section\s*32|vendor statement|s32|disclosure/i
  },
  title: {
    label: "Title and title plan",
    labelZh: "产权和产权图",
    pattern: /title|certificate of title|title plan|lot plan|plan of subdivision/i
  },
  planning: {
    label: "Planning / zoning / overlays",
    labelZh: "规划 / 分区 / 覆盖层",
    pattern: /planning|zoning|zone|overlay|council|neighbourhood residential|general residential/i
  },
  photos: {
    label: "Current photos / condition evidence",
    labelZh: "当前照片 / 房况证据",
    pattern: /photo|photos|image|facade|kitchen|bathroom|condition|renovated|jpg|jpeg|png|heic/i
  },
  street: {
    label: "Street, access and parking review",
    labelZh: "街道、进出和停车复核",
    pattern: /street|road|access|parking|traffic|quiet|wide|narrow|tree/i
  }
};

function normalizeAddress(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\boakley\b|\boaklrigh\b/g, "oakleigh")
    .replace(/\bmelnourne\b|\bmelbourn\b/g, "melbourne")
    .replace(/\bspencer\d+\b/g, "spencer")
    .replace(/\bapt(\d+)\b/g, "apt $1")
    .replace(/\bapartment(\d+)\b/g, "apartment $1")
    .replace(/\bu\s*(\d+)\b/g, "unit $1")
    .replace(/\bunit(\d+)\b/g, "unit $1")
    .replace(/\b(\d+)\s*-\s*(\d+)\b/g, "$1/$2")
    .replace(/\b(no|num|number|#)\s*(\d+)\b/g, "$2")
    .replace(/[,.-]/g, " ")
    .replace(/\bvic\b/g, "")
    .replace(/\b3\d{3}\b/g, "")
    .replace(/\bst\b/g, "street")
    .replace(/\bav\b|\bave\b/g, "avenue")
    .replace(/\brd\b/g, "road")
    .replace(/\bgr\b/g, "grove")
    .replace(/\s+/g, " ")
    .trim();
}

function getAddressSignature(value) {
  const normalized = normalizeAddress(value);
  const slashMatch = normalized.match(/\b(\d+)\s*\/\s*(\d+)\b/);
  const unitMatch = normalized.match(/\bunit\s+(\d+)\b/);
  const apartmentMatch = normalized.match(/\b(?:apartment|apt|flat)\s+([a-z]?\d+[a-z]?)\b/);
  const streetMatch = normalized.match(/\b(\d+)\s+([a-z]+(?:\s+[a-z]+)*)\s+(street|avenue|road|grove|drive|court|crescent|parade|place|lane)\b/);
  const streetNumber = slashMatch?.[2] || streetMatch?.[1] || "";
  const streetName = streetMatch ? `${streetMatch[2]} ${streetMatch[3]}` : "";
  const unitNumber = slashMatch?.[1] || apartmentMatch?.[1] || unitMatch?.[1] || "";
  const unitWordStartsAddress = Boolean(normalized.match(/^unit\s+\d+\s+[a-z]+/));
  const ambiguousUnitAsStreetNumber = unitWordStartsAddress && unitNumber === streetNumber;
  const hasApartmentSignal = /\bapartment\b|\bapt\b|\bflat\b|\blevel\s+\d+\b|^\s*(?:\d{3,5}|[a-z]\d+[a-z]?)\s*\//.test(normalized);
  const hasUnitSignal = /\bunit\b|\b\d+\s*\/\s*\d+\b|\bapartment\b|\bapt\b|\bflat\b/.test(normalized);

  return {
    normalized,
    unitNumber,
    streetNumber,
    streetName,
    hasUnitSignal,
    hasApartmentSignal,
    ambiguousUnitAsStreetNumber
  };
}

function getValuationMatchScore(item, inputSignature, selectedType = "") {
  const selectedTypeMatches = selectedType ? item.type === selectedType : true;
  if (selectedType && !selectedTypeMatches) return -1;
  const itemRequiresUnitSignal = isAttachedOrStrataType(item.type) || item.aliases.some((alias) => getAddressSignature(alias).hasUnitSignal);

  return item.aliases.reduce((bestScore, alias) => {
    const aliasSignature = getAddressSignature(alias);
    let score = -1;

    if (aliasSignature.normalized === inputSignature.normalized) {
      score = 100;
    } else if (
      aliasSignature.streetName &&
      inputSignature.streetName &&
      aliasSignature.streetName === inputSignature.streetName &&
      aliasSignature.streetNumber &&
      inputSignature.streetNumber &&
      aliasSignature.streetNumber === inputSignature.streetNumber
    ) {
      if (itemRequiresUnitSignal && !inputSignature.hasUnitSignal) return bestScore;
      score = 60;

      if (aliasSignature.unitNumber && inputSignature.unitNumber) {
        if (aliasSignature.unitNumber === inputSignature.unitNumber) {
          score += 30;
        } else if (!inputSignature.ambiguousUnitAsStreetNumber) {
          score = -1;
        }
      } else if (inputSignature.unitNumber && !aliasSignature.unitNumber && !inputSignature.ambiguousUnitAsStreetNumber) {
        score = -1;
      } else if (inputSignature.hasUnitSignal && item.type === "House") {
        score = -1;
      }
    }

    if (score >= 0 && selectedTypeMatches) score += 10;
    return Math.max(bestScore, score);
  }, -1);
}

// findValuation removed — API-only, no static data
// createInferredSameComplexValuation removed — API-only
// createInferredSameStreetValuation removed — API-only
// createInferredSuburbValuation removed — API-only
function createInferredNearbyTypeValuation(address, selectedType = "", selectedState = "", enteredSuburb = "") {
  const inferredAddress = String(address || "").trim();
  const suburbLabel = enteredSuburb || suburbFromAddress(inferredAddress);
  if (!inferredAddress || selectedType === "Commercial") return null;

  const candidates = valuations
    .map((item) => {
      if (selectedType === "Vacant land" && item.type !== "Vacant land") return null;
      if (selectedType !== "Vacant land" && item.type === "Vacant land") return null;
      const compatibleBuiltForm = isAttachedOrStrataType(item.type) === isAttachedOrStrataType(selectedType);
      if (item.type !== selectedType && !compatibleBuiltForm) return null;
      return {
        item,
        score: item.type === selectedType ? 3 : 1
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);

  if (!candidates.length) return null;

  const base = candidates[0].item;
  const propertyType = selectedType || base.type;

  return {
    ...base,
    ...buildComparableDrivenEstimate(base.comparables, "Low"),
    address: inferredAddress,
    addressZh: inferredAddress,
    propertyState: selectedState || stateFromAddress(inferredAddress),
    propertySuburb: suburbLabel,
    type: propertyType,
    confidence: "Low",
    status: "Low",
    reasons: [
      `${inferredAddress} does not yet have direct same-address or same-suburb evidence attached, so the model expands to the nearest available same-type comparable pool.`,
      `The estimate is calculated from nearby ${propertyType.toLowerCase()} evidence as a preliminary valuation, with lower confidence until closer sales are collected.`,
      "Google Maps, current title, building form, photos and recent same-type sales inside the closest practical radius should be checked to tighten the result.",
      ...base.reasons.slice(0, 2)
    ],
    reasonsZh: [
      `${inferredAddress} 目前还没有同地址或同 suburb 的直接证据，因此模型会扩大到最近可用的同类型 comparable 池。`,
      `本估值根据附近 ${propertyType} 证据计算初步估值；在收集到更近成交前，置信度会降低。`,
      "应继续核对 Google Maps、当前 title、建筑形态、照片，以及最近可行半径内的同类型成交，以收窄结果。",
      ...base.reasonsZh.slice(0, 2)
    ],
    builtFormVerification: {
      status: "nearby-type-inferred",
      summary: `${inferredAddress} is valued from the nearest available same-type comparable pool until closer evidence is collected.`,
      summaryZh: `${inferredAddress} 在收集到更近证据前，先用最近可用的同类型 comparable 池估值。`,
      currentForm: propertyType,
      currentFormZh: propertyType,
      legacyRisk: "Nearby same-type evidence can differ materially from the subject address by suburb, school zone, street quality, building age, strata plan and condition.",
      legacyRiskZh: "附近同类型证据可能因 suburb、校区、街道质量、楼龄、strata plan 和房况与目标地址明显不同。",
      action: "Verify the address on Google Maps, then keep expanding or tightening the comparable radius until enough same-type sales support the estimate.",
      actionZh: "先用 Google Maps 核验地址，再按半径扩大或收紧 comparable 搜索，直到有足够同类型成交支撑估值。"
    },
    map: {
      ...base.map,
      target: getAddressSignature(inferredAddress).streetNumber || "Subject"
    }
  };
}

function formatMoney(amount) {
  if (!Number.isFinite(amount)) return "Manual review";
  if (amount >= 1000000) {
    const value = amount / 1000000;
    return `$${value.toFixed(value >= 10 ? 1 : 2).replace(/\.?0+$/, "")}m`;
  }
  return `$${Math.round(amount / 1000)}k`;
}

function buildComparableDrivenEstimate(comparables = [], confidence = "Low") {
  const prices = comparables.map((row) => parseComparablePrice(row[1])).filter(Boolean).sort((a, b) => a - b);
  if (!prices.length) {
    return {
      value: "Manual review required",
      midpoint: "Manual review",
      midpointValue: NaN
    };
  }
  const middle = Math.floor(prices.length / 2);
  const midpointValue = prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
  const confidenceBuffer = confidence === "Low-Medium" ? 0.08 : confidence === "Medium" ? 0.06 : 0.12;
  const low = Math.min(prices[0], midpointValue * (1 - confidenceBuffer));
  const high = Math.max(prices[prices.length - 1], midpointValue * (1 + confidenceBuffer));
  return {
    value: `${formatMoney(low)} - ${formatMoney(high)}`,
    midpoint: formatMoney(midpointValue),
    midpointValue
  };
}

function applyComparableSalesModel(data, confidence = data.confidence || "Low") {
  return {
    ...data,
    ...buildComparableDrivenEstimate(data.comparables, confidence)
  };
}

function inferPropertyTypeFromAddress(address, directAddressMatch = null, selectedType = "") {
  if (directAddressMatch) return directAddressMatch.type;
  if (selectedType === "Commercial") return "Commercial";
  const normalized = normalizeAddress(address);
  const signature = getAddressSignature(address);

  if (/\b(vacant land|development site|land only|land)\b/.test(normalized)) return "Vacant land";
  if (/\b(shop|retail|office|warehouse|commercial|factory)\b/.test(normalized)) return "Commercial";
  if (signature.hasApartmentSignal) return "Apartment";

  if (signature.hasUnitSignal) {
    if (isAttachedOrStrataType(selectedType)) return selectedType;
    const sameComplexType = valuations
      .map((item) => {
        if (!isAttachedOrStrataType(item.type)) return null;
        const hasSameComplexAlias = item.aliases.some((alias) => {
          const aliasSignature = getAddressSignature(alias);
          return (
            aliasSignature.streetName === signature.streetName &&
            aliasSignature.streetNumber === signature.streetNumber
          );
        });
        if (!hasSameComplexAlias) return null;
        return item.type;
      })
      .filter(Boolean)[0];
    return sameComplexType || "Unit";
  }

  const sameStreetType = valuations
    .map((item) => {
      const hasSameStreetAlias = item.aliases.some((alias) => {
        const aliasSignature = getAddressSignature(alias);
        return aliasSignature.streetName === signature.streetName;
      });
      if (!hasSameStreetAlias) return null;
      return item.type;
    })
    .filter((type) => type && !isAttachedOrStrataType(type))[0];

  if (sameStreetType) return sameStreetType;
  if (selectedType && selectedType !== "House") return selectedType;
  return "House";
}
function createUnavailableValuation(address, inferredType = "House", selectedState = "", enteredSuburb = "") {
  return {
    ...valuations[0],
    address: address || "Unknown address",
    propertyState: selectedState,
    propertySuburb: enteredSuburb,
    type: inferredType,
    value: "Manual review required",
    midpoint: "Manual review",
    midpointValue: NaN,
    confidence: "Low",
    status: "Low",
    reasons: [
      "The address could not be parsed into a usable residential valuation intake.",
      selectedState === "VIC"
        ? "A real deployment would call the valuation API, title data and comparable-sales sources."
        : `${selectedState} intake is ready, but valuation data for this state will be connected in a later release.`,
      "Please check the street number, street name, suburb and state, then try again."
    ],
    reasonsZh: [
      "该地址暂时无法解析成可用的住宅估值入口。",
      selectedState === "VIC"
        ? "真实部署时会调用估值 API、产权资料和可比成交数据源。"
        : `${selectedState} 的地址入口已经准备好，但该州估值数据会在后续版本接入。`,
      "请检查门牌号、街名、suburb 和州后再试。"
    ],
    comparables: [],
    location: {
      rank: "Unknown",
      type: "Unknown",
      amenity: "Unknown",
      parking: "Unknown",
      rankZh: "未知",
      typeZh: "未知",
      amenityZh: "未知",
      parkingZh: "未知"
    },
    suburb: ["No suburb fundamentals available for this intake."],
    suburbZh: ["该入口暂无区域基本面。"],
    planning: {
      landSource: "Unknown",
      granny: "Unknown",
      approval: "Not assessed",
      landSourceZh: "未知",
      grannyZh: "未知",
      approvalZh: "未评估"
    },
    map: {}
  };
}

async function runAddressValuation(address, selectedType = "", selectedState = "", effectiveSuburb = "") {
  const normalizedSuburb = normalizeSuburbName(effectiveSuburb);
  const resolvedState = explicitStateFromAddress(address) || selectedState;
  const inferredType = inferPropertyTypeFromAddress(address, null, selectedType);

  if (inferredType === "Commercial") {
    return {
      ...commercialPendingValuation,
      address: address || commercialPendingValuation.address,
      addressZh: address || commercialPendingValuation.addressZh,
      propertyState: resolvedState,
      propertySuburb: normalizedSuburb || effectiveSuburb
    };
  }

  try {
    var leadContactId = null;
    try {
      var stored = localStorage.getItem("aushomevalue.leadContactId");
      if (stored) leadContactId = parseInt(stored, 10) || null;
    } catch (_) {}

    // Choose endpoint based on registration status:
    // - No leadContactId  → /api/valuation (free tier)
    // - Has leadContactId → /api/valuation-lead (registered tier)
    var endpoint = leadContactId ? "/api/valuation-lead" : "/api/valuation";
    var body = {
      address,
      suburb: normalizedSuburb,
      state: resolvedState,
      propertyType: inferredType,
      landSize: parseInt(byId("land-size").value) || undefined,
      useDatabaseFallback: true
    };
    if (leadContactId) {
      body.leadContactId = leadContactId;
    }
    var response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    var result = await response.json();

    // ── 地址核验冲突：先读 JSON 再判断状态码 ──
    if (result.status === "address-mismatch") {
      var mm = result.mismatch || {};
      return {
        ...createUnavailableValuation(address, inferredType, resolvedState, normalizedSuburb),
        addressMismatch: true,
        mismatchType: mm.type || "suburb",
        mismatchInput: mm.inputSuburb || "",
        mismatchVerified: mm.verifiedSuburb || "",
        mismatchFailures: mm.failures || [],
        mismatchMessage: mm.message || result.error || "地址信息核验不一致",
        addressZh: mm.message || result.error || "地址信息核验不一致"
      };
    }

    if (!response.ok) throw new Error(result.error || `Valuation API returned ${response.status}`);

    /* ── Phase 1B: Handle free summary format (result.estimate directly, not result.valuation.estimate) ── */
    if (result.estimate && !result.valuation) {
      // Free summary format from Phase 1B
      var est = result.estimate;
      var conf = result.confidence || {};
      return {
        address: result.address || address,
        addressZh: result.address || address,
        propertyState: resolvedState,
        propertySuburb: normalizedSuburb,
        type: result.propertyType || inferredType,
        value: est.low && est.high
          ? "$" + Number(est.low).toLocaleString("en-AU") + " - $" + Number(est.high).toLocaleString("en-AU")
          : "Pending",
        midpoint: est.midpoint ? "$" + Number(est.midpoint).toLocaleString("en-AU") : "Pending",
        midpointValue: est.midpoint || NaN,
        low: est.low || null,
        high: est.high || null,
        confidence: conf.label || "",
        confidenceZh: conf.label || "",
        status: conf.label || "",
        statusZh: conf.label || "",
        customerDataStatus: result.customerDataStatus || "",
        valuationMode: "standard_house",
        experimentalLabel: null,
        modelVersion: "",
        comparables: Array.isArray(result.comparables) ? result.comparables.map(function(c) {
          return [
            c.address || "",
            c.salePrice ? "$" + Number(c.salePrice).toLocaleString("en-AU") : "",
            c.saleDate || "",
            c.distance != null ? c.distance.toFixed(2) + " km" : (c.distanceMeters ? c.distanceMeters + "m" : ""),
            c.bedrooms != null ? c.bedrooms + " 房" : "",
            c.bathrooms != null ? c.bathrooms + " 卫" : "",
            c.carSpaces != null ? c.carSpaces + " 车位" : "",
            c.landSize ? c.landSize + "m²" : ""
          ];
        }) : [],
        comparableCount: result.comparableCount || 0,
        reasons: result.keyFactors && result.keyFactors.length ? result.keyFactors : ["Free estimate based on comparable market data."],
        reasonsZh: result.keyFactors && result.keyFactors.length ? result.keyFactors : ["基于可比市场数据的免费估值。"],
        dataLimitations: result.dataLimitations || [],
        lockedPreview: result.lockedPreview || null,
        location: result.location || emptyValuation.location,
        planning: result.planning || emptyValuation.planning,
        suburb: result.suburb || [],
        modelNotes: [],
        map: {},
        mapZh: {},
        registrationTier: true,
        medianPrice: result.medianPrice != null ? result.medianPrice : null,
        schools: Array.isArray(result.schools) ? result.schools : [],
        opportunityPreview: result.opportunityPreview || null,
        evidenceSummary: "",
        paymentsEnabled: result.paymentsEnabled === true,
        reportDraftToken: result.reportDraftToken || null,
        draftExpiresAt: result.draftExpiresAt || null,
        propertyFutureOutlook: result.propertyFutureOutlook || null,
        evidenceSummaryZh: ""
      };
    }

    /* ── Old format (fallback): result.valuation.estimate ── */
    if (!result.valuation?.ok || !result.valuation.estimate) {
      throw new Error(result.message || "Valuation engine returned no estimate");
    }
    var acc = result.valuation.acceptedComparables || [];
    var est_old = result.valuation.estimate;
    var conf_old = result.valuation.confidence || {};

    // 确定证据模式展示文案
    const customerDataStatus = result.customerDataStatus || "unavailable";

    return {
      address,
      addressZh: address,
      propertyState: result.subject?.state || resolvedState,
      propertySuburb: result.subject?.suburb || normalizedSuburb,
      type: result.subject?.propertyType || inferredType,
      value: `$${(est.low / 1000000).toFixed(3)}m - $${(est.high / 1000000).toFixed(3)}m`,
      midpoint: `$${(est.midpoint / 1000000).toFixed(3)}m`,
      midpointValue: est.midpoint,
      confidence: conf.label || "Low",
      confidenceZh: conf.label || "低",
      status: conf.label || "Low",
      statusZh: conf.label || "低",
      customerDataStatus: customerDataStatus,
      valuationMode: result.valuationMode || "standard_house",
      experimentalLabel: result.largeLotResult?.experimental || null,
      modelVersion: result.modelVersion || "",
      comparables: acc.map(c => [
        c.address || "",
        c.salePrice ? `$${c.salePrice.toLocaleString()}` : "",
        c.saleDate || "",
        c.distanceMeters ? `${c.distanceMeters}m` : "",
        c.bedrooms != null ? `${c.bedrooms} 房` : "",
        c.bathrooms != null ? `${c.bathrooms} 卫` : "",
        c.carSpaces != null ? `${c.carSpaces} 车位` : "",
        c.landSize ? `${c.landSize}m²` : ""
      ]),
      reasons: [language === "zh" ? "估值已生成" : "Valuation generated"],
      reasonsZh: [language === "zh" ? "估值已生成" : "Valuation generated"],
      location: emptyValuation.location,
      planning: emptyValuation.planning,
      suburb: [],
      modelNotes: [],
      map: {},
      mapZh: {},
      evidenceSummary: "",
      paymentsEnabled: result.paymentsEnabled === true,
      reportDraftToken: result.reportDraftToken || null,
      draftExpiresAt: result.draftExpiresAt || null,
      propertyFutureOutlook: result.propertyFutureOutlook || null,
      evidenceSummaryZh: ""
    };

  } catch (error) {
    console.warn("Live valuation unavailable:", error.message);
    currentReportDraft = null; // Phase 1E3D-1A: clear draft on valuation failure
    return createUnavailableValuation(address, inferredType, resolvedState, normalizedSuburb);
  }
}
function setList(id, items) {
  const element = byId(id);
  element.innerHTML = "";
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    element.appendChild(li);
  });
}

function getLocalizedArray(data, key) {
  return language === "zh" && data[`${key}Zh`] ? data[`${key}Zh`] : data[key];
}

function getLocalizedPlanning(data, key) {
  return language === "zh" && data.planning[`${key}Zh`] ? data.planning[`${key}Zh`] : data.planning[key];
}

function getLocalizedLocation(data, key) {
  return language === "zh" && data.location[`${key}Zh`] ? data.location[`${key}Zh`] : data.location[key];
}

function getLocalizedModelNotes(data) {
  return language === "zh" && data.modelNotesZh ? data.modelNotesZh : data.modelNotes || [];
}

function getPlanningLabels(data) {
  if (data.planningLabels?.[language]) return data.planningLabels[language];
  return labelSets[language].factLabels.slice(4, 7);
}

function renderPropertyFutureOutlook(outlook) {
  var panel = byId("property-future-outlook");
  if (!panel) return;
  if (!outlook || outlook.futureOpportunityIndex == null) {
    panel.style.display = "none";
    return;
  }

  var score = Number(outlook.futureOpportunityIndex);
  if (!Number.isFinite(score)) {
    panel.style.display = "none";
    return;
  }

  var scoreEl = byId("property-future-outlook-score");
  var bandEl = byId("property-future-outlook-band");
  var detailEl = byId("property-future-outlook-detail");
  var reasonEl = byId("property-future-outlook-reason");

  panel.style.display = "";
  if (scoreEl) scoreEl.textContent = score.toFixed(1).replace(/\.0$/, "") + "/100";
  if (bandEl) bandEl.textContent = outlook.band || (language === "zh" ? "未来机会指数" : "Future Opportunity Index");
  if (detailEl) {
    var horizon = outlook.forecastHorizon || "3-5 years";
    var confidence = outlook.confidence || "Low";
    detailEl.textContent = (language === "zh")
      ? horizon + " 机会指数 · 置信度 " + confidence + " · 非价格预测"
      : horizon + " opportunity index · " + confidence + " confidence · not a price forecast";
  }
  if (reasonEl) {
    var reasons = Array.isArray(outlook.reasons) ? outlook.reasons : [];
    var risks = Array.isArray(outlook.risks) ? outlook.risks : [];
    var text = reasons.slice(0, 2).join(" · ");
    if (risks.length > 0) text += (text ? " | " : "") + "Risk: " + risks.slice(0, 1).join(" · ");
    reasonEl.textContent = text || (language === "zh" ? "当前数据不足，指数已下调置信度。" : "Limited property-specific data; confidence has been adjusted.");
  }
}

const dynamicText = {
  zh: {
    "Low": "低",
    "Low-Medium": "低至中等",
    "Medium": "中等",
    "Medium-High": "中高",
    "High": "高",
    "Good": "良好",
    "Strong": "强",
    "Unknown": "未知",
    "Not assessed": "未评估",
    "Manual review": "人工复核",
    "Manual review required": "需要人工复核",
    "Pending": "待输入"
  }
};

function localizeValue(value) {
  if (language !== "zh") return value;
  if (dynamicText.zh[value]) return dynamicText.zh[value];
  if (/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}$/.test(value)) {
    const [month, year] = value.split(" ");
    const monthNumber = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(month) + 1;
    return `${year}年${monthNumber}月`;
  }
  if (/^\d+ sqm$/.test(value)) return value.replace(" sqm", " 平方米");
  if (/^\d+ bed$/.test(value)) return value.replace(" bed", "房");
  if (value === "Guide") return "指导价";
  return value;
}

function readFileText(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsText(file);
  });
}

function detectEvidenceTypes(fileName, content) {
  const haystack = `${fileName}\n${content}`.toLowerCase();
  return Object.entries(evidenceTypes)
    .filter(([, config]) => config.pattern.test(haystack))
    .map(([key]) => key);
}

function getEvidenceLabel(type) {
  const config = evidenceTypes[type];
  return language === "zh" ? config.labelZh : config.label;
}

function formatEvidenceRange(midpointValue, rangePercent) {
  if (!Number.isFinite(midpointValue)) {
    return { value: "Manual review", midpoint: "Manual review" };
  }
  const low = midpointValue * (1 - rangePercent);
  const high = midpointValue * (1 + rangePercent);
  return {
    value: `${formatMoney(low)} - ${formatMoney(high)}`,
    midpoint: formatMoney(midpointValue)
  };
}

function renderEvidenceReview(summary) {
  uploadedEvidenceSummary = summary || [];
  const panel = byId("evidence-review");
  if (!uploadedEvidenceSummary.length) {
    panel.classList.add("hidden");
    byId("evidence-review-list").innerHTML = "";
    return;
  }
  setList("evidence-review-list", uploadedEvidenceSummary);
  panel.classList.remove("hidden");
}

function buildEvidenceSummary(files, detectedTypes, _adjustedMidpoint, _rangePercent, lang = language) {
  const detectedLabels = detectedTypes.map((type) => {
    const config = evidenceTypes[type];
    return lang === "zh" ? config.labelZh : config.label;
  });
  if (lang === "zh") {
    return [
      "已读取 " + files.length + " 个文件：" + files.map((f) => f.name).join("、"),
      "识别资料：" + (detectedLabels.join("、") || "未识别，需要人工复核"),
      "资料已收到，待进一步复核。当前估值未因此调整。",
      "这些资料会进入报告的 evidence review 部分。"
    ];
  }
  return [
    "Read " + files.length + " file" + (files.length === 1 ? "" : "s") + ": " + files.map((f) => f.name).join(", "),
    "Recognised evidence: " + (detectedLabels.join(", ") || "unclassified, manual review required"),
    "Evidence received and logged for review. The current estimate has not been adjusted.",
    "These items will be included in the evidence review section of the report."
  ];
}

function applyEvidenceSources(sources, sourceLabel) {
  if (!Number.isFinite(currentValuation.midpointValue)) {
    byId("upload-message").textContent =
      language === "zh"
        ? "请先输入地址并生成估值，再上传资料。"
        : "Please enter an address and generate an estimate before uploading evidence.";
    return;
  }
  if (!sources.length) return;
  const fileList = sources.map((source) => ({ name: source.name }));
  const fileTexts = sources.map((source) => source.text || "");
  const detectedTypes = [
    ...new Set(sources.flatMap((source) => detectEvidenceTypes(source.name, source.text)))
  ];
  const evidenceSummary = buildEvidenceSummary(fileList, detectedTypes, null, null, "en");
  const evidenceSummaryZh = buildEvidenceSummary(fileList, detectedTypes, null, null, "zh");
  const revisedValuation = {
    ...currentValuation,
    evidenceSummary,
    evidenceSummaryZh
  };
  renderValuation(revisedValuation);
  renderEvidenceReview(evidenceSummary);
  byId("upload-message").textContent =
    language === "zh"
      ? fileList.length + " 项资料已收到，待进一步复核。"
      : fileList.length + " " + (sourceLabel || "uploaded") + " item" + (fileList.length === 1 ? "" : "s") + " received and logged for review.";
}

async function applyEvidenceFiles(files) {
  const fileList = Array.from(files);
  if (!fileList.length) return;
  const fileTexts = await Promise.all(fileList.map((file) => readFileText(file)));
  applyEvidenceSources(
    fileList.map((file, index) => ({ name: file.name, text: fileTexts[index] })),
    "uploaded"
  );
}

function applyManualDataNotes() {
  const notes = byId("manual-data-notes").value.trim();
  if (!notes) {
    byId("upload-message").textContent =
      language === "zh" ? "请先填写手工资料内容。" : "Please enter manual property notes first.";
    return;
  }
  byId("manual-data-modal").close();
  applyEvidenceSources([{ name: "manual-property-notes.txt", text: notes }], "manual");
  byId("manual-data-notes").value = "";
  scrollToSection("#uploads");
}

function addressSeed(address) {
  return [...address].reduce((total, char) => total + char.charCodeAt(0), 0);
}

function renderMap(data) {
  const mapContainer = document.getElementById("map-container");
  if (!mapContainer) return;

  if (mapInstance) {
    mapInstance.remove();
    mapInstance = null;
  }
  const lat = data.lat || (data.coordinates?.lat);
  const lon = data.lon || (data.coordinates?.lon);
  if (!lat || !lon) {
    renderMapFallback(data, "missing-coordinates");
    return;
  }
  renderLeafletMap(lat, lon, data);
}

function renderMapFallback(data, reason) {
  const container = byId("map-container");
  if (!container) return;
  container.classList.add("map-fallback");
  container.textContent = "";

  const title = document.createElement("h3");
  title.textContent = language === "zh" ? "位置上下文" : "Location context";
  container.appendChild(title);

  const intro = document.createElement("p");
  intro.textContent = language === "zh"
    ? "地图预览需要可靠坐标或地图服务。当前先展示这套房产的微位置读数，避免空白或误导性地图。"
    : "Map preview needs reliable coordinates or map service availability. For now, this card summarises the micro-location signals instead of leaving a blank map.";
  container.appendChild(intro);

  const list = document.createElement("ul");
  const items = [
    [language === "zh" ? "街道评分" : "Street rank", getLocalizedLocation(data, "rank")],
    [language === "zh" ? "便利度" : "Amenity access", getLocalizedLocation(data, "amenity")],
    [language === "zh" ? "停车压力" : "Parking pressure", getLocalizedLocation(data, "parking")],
    [language === "zh" ? "街道类型" : "Street type", getLocalizedLocation(data, "type")]
  ];
  items.forEach(function (item) {
    if (item[1] == null || item[1] === "" || item[1] === "—") return;
    const li = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = item[0];
    const value = document.createElement("strong");
    value.textContent = typeof item[1] === "number" ? item[1] + "/100" : String(item[1]);
    li.appendChild(label);
    li.appendChild(value);
    list.appendChild(li);
  });
  container.appendChild(list);

  const note = document.createElement("p");
  note.className = "map-fallback-note";
  note.textContent = reason === "map-library"
    ? (language === "zh" ? "地图组件未加载时显示此摘要。" : "This summary appears when the map component is unavailable.")
    : (language === "zh" ? "坐标可用后将显示地图预览。" : "A map preview will appear when coordinates are available.");
  container.appendChild(note);
}

async function fetchNominatimSuburb(suburb, state, data) {
  try {
    const q = encodeURIComponent(`${suburb} ${state}, Australia`);
    const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1`);
    if (!res.ok) throw new Error("Nominatim fetch failed");
    const json = await res.json();
    if (json?.length) renderLeafletMap(parseFloat(json[0].lat), parseFloat(json[0].lon), data);
  } catch (err) {
    console.warn("Nominatim lookup:", err.message);
  }
}

function renderLeafletMap(lat, lon, data) {
  const container = byId("map-container");
  if (!container) return;
  if (typeof L === "undefined") {
    renderMapFallback(data, "map-library");
    return;
  }
  container.classList.remove("map-fallback");
  container.textContent = "";
  const zoom = data.zoom || 16;
  mapInstance = L.map(container, { center: [lat, lon], zoom, zoomControl: true, attributionControl: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(mapInstance);
  L.marker([lat, lon]).addTo(mapInstance).bindPopup(data.address || "Property");
  if (data.comparables?.length) {
    data.comparables.slice(0, 5).forEach(comp => {
      if (comp.lat && comp.lon) {
        L.circleMarker([comp.lat, comp.lon], { radius: 6, color: "#c0392b", fillColor: "#e74c3c", fillOpacity: 0.7 })
          .addTo(mapInstance).bindPopup(`$${comp.salePrice?.toLocaleString() || ""}: ${comp.address}`);
      }
    });
  }
  setTimeout(() => mapInstance.invalidateSize(), 300);
}

function renderComparables(rows, comparableCount) {
  const body = byId("comparables-body");
  body.innerHTML = "";
  if (!rows || rows.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8;
    td.style.cssText = "text-align:center;padding:24px 16px;color:#889994;font-size:0.85rem;";
    if (comparableCount && comparableCount > 0) {
      if (unlocked) {
        td.textContent = document.documentElement.lang === "zh"
          ? comparableCount + " 条可比成交数据可用。"
          : comparableCount + " comparable sales available.";
      } else {
        td.textContent = document.documentElement.lang === "zh"
          ? comparableCount + " 条可比成交数据已找到，注册后查看详情。"
          : comparableCount + " comparable sales found — register to view details.";
      }
    } else {
      td.textContent = document.documentElement.lang === "zh"
        ? "输入地址并获取估值后将显示可比成交数据。"
        : "Comparable sales will appear after entering an address and getting an estimate.";
    }
    tr.appendChild(td);
    body.appendChild(tr);
    return;
  }
  const visibleRows = unlocked ? rows : rows.slice(0, 2);
  visibleRows.forEach((row) => {
    const tr = document.createElement("tr");
    row.forEach((cell, index) => {
      const td = document.createElement("td");
      if (index === 3) {
        // 距离列 — pill 样式
        const pill = document.createElement("span");
        pill.className = "pill";
        pill.textContent = localizeValue(cell);
        td.appendChild(pill);
      } else {
        td.textContent = localizeValue(cell);
      }
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function renderValuation(data) {
  hasValuationResult = true;
  /* Handle Phase 1B free summary format (from /api/valuation) or old format */
  if (data.estimate && !data.valuation) {
    // Free summary format: transform to show in old layout where possible
    var freeData = {
      address: data.address || "",
      type: data.propertyType || "House",
      value: data.estimate.midpoint ? "$" + Number(data.estimate.midpoint).toLocaleString("en-AU") : "Pending",
      midpoint: data.estimate.midpoint ? "$" + Number(data.estimate.midpoint).toLocaleString("en-AU") : "Pending",
      midpointValue: data.estimate.midpoint || NaN,
      low: data.estimate.low || null,
      high: data.estimate.high || null,
      confidence: data.confidence && data.confidence.label ? data.confidence.label : "Pending",
      confidenceScore: data.confidence && data.confidence.dataScore ? data.confidence.dataScore : null,
      status: data.confidence && data.confidence.label ? data.confidence.label : "Pending",
      reasons: data.keyFactors && data.keyFactors.length ? data.keyFactors : ["Free estimate based on comparable market data."],
      reasonsZh: data.keyFactors && data.keyFactors.length ? data.keyFactors : ["基于可比市场数据的免费估值。"],
      comparables: [],
      comparableCount: data.comparableCount || 0,
      customerDataStatus: data.customerDataStatus || "unavailable",
      dataLimitations: data.dataLimitations || [],
      lockedPreview: data.lockedPreview || null,
      reportDraftToken: data.reportDraftToken || null,
      draftExpiresAt: data.draftExpiresAt || null,
      // Payments gate: fail-closed — only true when API explicitly says so
      paymentsEnabled: data.paymentsEnabled === true,
      propertyState: data.propertyState || stateFromAddress(data.address),
      propertySuburb: data.propertySuburb || suburbFromAddress(data.address)
    };
    data = freeData;
  } else if (data.valuation) {
    // Old full format — extract fields for display
    var v = data.valuation || {};
    var e = v.estimate || {};
    var subj = data.subject || {};
    var c = v.confidence || {};
    data.address = subj.address || data.address || "";
    data.value = e.midpoint ? "$" + Number(e.midpoint).toLocaleString("en-AU") : v.value || "Pending";
    data.midpoint = e.midpoint ? "$" + Number(e.midpoint).toLocaleString("en-AU") : "Pending";
    data.midpointValue = e.midpoint || NaN;
    data.low = e.low || null;
    data.high = e.high || null;
    data.confidence = c.label || "Pending";
    data.status = c.label || "Pending";
    data.comparableCount = (v.acceptedComparables || []).length;
    data.lockedPreview = null;
  }

  currentValuation = {
    ...data,
    propertyState: data.propertyState || stateFromAddress(data.address),
    propertySuburb: data.propertySuburb || suburbFromAddress(data.address)
  };
  currentValuation.builtFormVerification = buildBuiltFormVerification(currentValuation);
  data = currentValuation;

  // Phase 1E3D-1A: Capture report draft token from valuation (memory only)
  if (data.reportDraftToken) {
    currentReportDraft = {
      token: data.reportDraftToken,
      expiresAt: data.draftExpiresAt || null,
      address: data.address || ""
    };
  } else if (data.addressMismatch) {
    // Address mismatch — clear regardless
    currentReportDraft = null;
  } else if (!data.reportDraftToken && currentValuation.status === "Pending") {
    // No new token and status is Pending (init/error flow):
    // only clear if we don't already have a valid unexpired token.
    var _hasValidDraft = currentReportDraft && currentReportDraft.expiresAt && new Date(currentReportDraft.expiresAt) > new Date();
    if (!_hasValidDraft) {
      currentReportDraft = null;
    }
  }
  const planningLabels = getPlanningLabels(data);
  // 地址核验冲突：显示警告消息而非地址
  // Phase 1E3D-1A: Clear draft token on address mismatch or error
  if (data.addressMismatch) {
    const warnMsg = data.mismatchMessage || (language === "zh" ? "地址核验不一致，请确认" : "Address verification failed");
    byId("property-address").textContent = "⚠ " + warnMsg;
    byId("estimated-value").textContent = "—";
    byId("midpoint").textContent = "—";
    byId("confidence").textContent = "—";
    byId("mobile-property-address").textContent = "⚠ " + warnMsg;
    var mismatchUnlockBtn = byId("unlock-report");
    if (mismatchUnlockBtn) {
      mismatchUnlockBtn.disabled = true;
      mismatchUnlockBtn.setAttribute("aria-disabled", "true");
    }
    return;
  }
  byId("property-address").textContent = language === "zh" && data.addressZh ? data.addressZh : data.address;
  byId("estimated-value").textContent = localizeValue(data.value);
  byId("midpoint").textContent = localizeValue(data.midpoint);
  byId("confidence").textContent = localizeValue(data.confidence);
  byId("mobile-property-address").textContent = language === "zh" && data.addressZh ? data.addressZh : data.address;
  byId("mobile-estimated-value").textContent = localizeValue(data.value);
  byId("mobile-midpoint").textContent = localizeValue(data.midpoint);
  byId("mobile-confidence").textContent = localizeValue(data.confidence);
  byId("check-status").textContent = localizeValue(data.status);
  var rankScore = getLocalizedLocation(data, "rank");
  byId("street-rank").textContent = rankScore != null ? rankScore + "/100" : "—";
  byId("street-type").textContent = getLocalizedLocation(data, "type");
  var amenityScore = getLocalizedLocation(data, "amenity");
  byId("amenity-access").textContent = amenityScore != null ? amenityScore + "/100" : "—";
  var parkingScore = getLocalizedLocation(data, "parking");
  byId("parking-pressure").textContent = parkingScore != null ? parkingScore + "/100" : "—";
  byId("school-density").textContent = getLocalizedLocation(data, "schoolDensity");
  var occValue = getLocalizedLocation(data, "occupancyRate");
  byId("occupancy-rate").textContent = occValue ? occValue + " per dwelling" : (language === "zh" ? "数据待更新" : "Pending");
  renderMap(data);
  document.querySelectorAll(".fundamentals-grid .detail-panel:nth-child(2) dt").forEach((dt, index) => {
    dt.textContent = planningLabels[index] || dt.textContent;
  });
  byId("land-source").textContent = getLocalizedPlanning(data, "landSource");
  byId("granny-potential").textContent = getLocalizedPlanning(data, "granny");
  byId("approval-certainty").textContent = getLocalizedPlanning(data, "approval");
  renderPropertyFutureOutlook(data.propertyFutureOutlook);
  setList("reasons", getLocalizedArray(data, "reasons"));
  renderSuburbFundamentals(data.suburb, language);
  renderComparables(data.comparables, data.comparableCount);
  // 估值有有效数据时隐藏教育卡片（Fast starting point / Clear next steps）
  var hintsGrid = document.querySelector(".summary-card")?.closest("section")?.nextElementSibling;
  if (hintsGrid && !hintsGrid.classList.contains("grid-two")) hintsGrid = null;
  if (hintsGrid && data.status && data.status !== "Pending" && data.status !== "待输入" && data.status !== "待开放") {
    hintsGrid.style.display = "none";
  }
  // 显式展示证据来源标记
  const evidenceBadge = byId("evidence-badge-val");
  if (evidenceBadge) {
    const dataStatus = data.customerDataStatus || "unavailable";
    const hasValuation = data.valuation?.value && data.valuation.value !== "Manual review required";
    evidenceBadge.className = "evidence-badge";
    evidenceBadge.style.display = "flex";
    const labels = {
      sufficient: language === "zh" ? "✓ 基于近期市场证据" : "✓ Based on recent market evidence",
      limited: language === "zh" ? "📊 基于有限市场证据的初步估值" : "📊 Preliminary estimate, limited data",
      unavailable: language === "zh" ? "⏳ 该区域公开成交参考数据覆盖有限，地址已记录，后续补充数据后可复核" : "⏳ Comparable sales coverage for this suburb is currently limited. Address recorded for further review."
    };
    evidenceBadge.textContent = labels[dataStatus] || (language === "zh" ? "✗ 暂时无法生成估值" : "✗ Unable to generate valuation");
  }
    renderLoanScenario();
  renderMarketCrosscheck(data);
  // Phase 2: Three-tier lead/payment gate
  paymentsEnabled = data.paymentsEnabled;
  var layoutEl = document.querySelector(".layout");
  var unlockBtn2 = byId("unlock-report");
  var leadPanel2 = document.querySelector(".lead-panel");
  var isRegistered = !!getLeadContactId();
  var hasDraft = !!(currentReportDraft && currentReportDraft.token);

  // If registered (but not paid), unlock detail panels for click-to-expand
  if (isRegistered && !unlocked) {
    unlocked = true;
  }

  function showLeadPanel() {
    if (layoutEl) { layoutEl.classList.remove("payments-disabled"); }
    if (leadPanel2) { leadPanel2.style.display = ""; }
    if (unlockBtn2) {
      unlockBtn2.style.display = "";
      unlockBtn2.disabled = false;
      unlockBtn2.removeAttribute("aria-disabled");
    }
  }
  function hideLeadPanel() {
    if (leadPanel2) { leadPanel2.style.display = "none"; }
    if (unlockBtn2) { unlockBtn2.style.display = "none"; }
  }
  function setLeadMessage(text) {
    var existingLinkEl = byId("existing-unlock-link");
    if (existingLinkEl) {
      existingLinkEl.style.display = "";
      existingLinkEl.textContent = text;
    }
  }
  function setLeadPanelCopy(mode) {
    if (!leadPanel2) return;
    var eyebrowEl = leadPanel2.querySelector(".eyebrow");
    var titleEl = leadPanel2.querySelector('[data-i18n="checkout-title"]');
    var subtitleEl = leadPanel2.querySelector('[data-i18n="checkout-subtitle"]');
    var noteEl = leadPanel2.querySelector(".form-provider-note");
    if (mode === "paid") {
      if (eyebrowEl) eyebrowEl.textContent = language === "zh" ? "第三步 — 完整报告" : "Step 3 — Full report checkout";
      if (titleEl) titleEl.textContent = language === "zh" ? "解锁完整估值报告" : "Unlock Full Valuation Report";
      if (subtitleEl) subtitleEl.textContent = language === "zh"
        ? "你已解锁免费增强摘要。AUD $3.99 完整报告会补充完整可比成交表、估值方法说明、规划与分区信号、Future Outlook 解释和本房产的数据限制。"
        : "You have unlocked the free enhanced summary. The AUD $3.99 report adds the full comparable-sales table, valuation methodology notes, planning and zoning signals, Future Outlook explanations and this property's data limitations.";
      if (noteEl) {
        noteEl.style.display = "";
        noteEl.textContent = language === "zh"
          ? "免费注册用于查看摘要；一次性付款只解锁这一套房产的完整报告。你将跳转到 Stripe Checkout，本网站不会收集银行卡信息。"
          : "Free registration unlocks the summary; the one-time payment unlocks this property's full report only. You will be redirected to Stripe Checkout. No card details are collected on this site.";
      }
      return;
    }
    if (eyebrowEl) eyebrowEl.textContent = language === "zh" ? "第二步 — 免费注册" : "Step 2 — Free registration";
    if (titleEl) titleEl.textContent = language === "zh" ? "解锁增强摘要" : "Unlock Enhanced Summary";
    if (subtitleEl) subtitleEl.textContent = language === "zh"
      ? "免费注册后查看这套房产的 Future Score、关键机会、主要风险和样本可比销售。此步骤无需付款。"
      : "Register free to view this property's Future Score, key opportunities, key risks and sample comparable evidence. No payment is required for this step.";
    if (noteEl) {
      noteEl.style.display = "";
      noteEl.textContent = language === "zh"
        ? "此处不会收取付款。我们会安全保存你的注册信息，以便恢复报告摘要。"
        : "No payment is collected here. We securely store your registration so this property summary can be restored.";
    }
  }

  // Phase 2: Three-tier lead/payment gate
  // Free estimate → free registration insights → paid full report.
  if (isRegistered && hasDraft && paymentsEnabled) {
    // ── Registered + draft + payments live: show purchase button with price ──
    showLeadPanel();
    setLeadPanelCopy("paid");
    if (unlockBtn2) {
      unlockBtn2.textContent = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
    }
    setLeadMessage(language === "zh" ? "一次性付款解锁完整估值报告。" : "One-time payment unlocks the complete valuation report.");
  } else if (isRegistered) {
    // ── Registered tier: mid-tier data unlocked (no payment mode) ──
    if (layoutEl) { layoutEl.classList.remove("payments-disabled"); }
    hideLeadPanel();
    renderRegisteredTierCards(data, language);
  } else {
    // ── Free tier: show registration CTA. Payment is never shown before registration. ──
    showLeadPanel();
    setLeadPanelCopy("free");
    if (unlockBtn2) {
      unlockBtn2.textContent = language === "zh" ? "免费注册解锁增强摘要" : "Register Free to Unlock Enhanced Summary";
    }
    setLeadMessage(language === "zh"
      ? "免费注册后查看 Future Score、关键机会、主要风险和样本可比销售。"
      : "Free registration unlocks Future Score, key opportunities, key risks and sample comparable evidence. Paid full reports are separate.");
    hideRegisteredTierCards();
  }

  renderLockState();
  updatePurchaseButton();
  renderEvidenceReview(language === "zh" && data.evidenceSummaryZh ? data.evidenceSummaryZh : data.evidenceSummary);
  // 估值模式标签（大块地/标准）
  const modeBadge = byId("valuation-mode-badge");
  const mobileModeBadge = byId("mobile-valuation-mode-badge");
  if (data.valuationMode && data.valuationMode !== "standard_house") {
    const modeLabel = language === "zh"
      ? "🏡 大块地估值模式 (" + data.valuationMode + ")"
      : "🏡 Large-lot mode (" + data.valuationMode + ")";
    if (modeBadge) { modeBadge.style.display = "block"; modeBadge.textContent = modeLabel; }
    if (mobileModeBadge) { mobileModeBadge.style.display = "block"; mobileModeBadge.textContent = modeLabel; }
  } else {
    if (modeBadge) modeBadge.style.display = "none";
    if (mobileModeBadge) mobileModeBadge.style.display = "none";
  }

  // 实验性结果标签
  const expBadge = byId("experimental-badge");
  const mobileExpBadge = byId("mobile-experimental-badge");
  if (data.experimentalLabel) {
    const expText = data.experimentalLabel;
    if (expBadge) { expBadge.style.display = "block"; expBadge.textContent = expText; }
    if (mobileExpBadge) { mobileExpBadge.style.display = "block"; mobileExpBadge.textContent = expText; }
  } else {
    if (expBadge) expBadge.style.display = "none";
    if (mobileExpBadge) mobileExpBadge.style.display = "none";
  }
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.type === data.type);
  });
}

function setTexts(items) {
  Object.entries(items).forEach(([selector, text]) => {
    document.querySelectorAll(selector).forEach((element) => {
      element.textContent = text;
    });
  });
}

function syncBilingualVisibility() {
  const activeLanguage = language === "zh" ? "zh" : "en";
  document.querySelectorAll('[lang="en"], [lang="zh"]').forEach((element) => {
    element.hidden = element.getAttribute("lang") !== activeLanguage;
  });
}

function setCollectionText(selector, values) {
  document.querySelectorAll(selector).forEach((element, index) => {
    if (values[index]) element.textContent = values[index];
  });
}

function setInvestorDetail(labels) {
  document.querySelectorAll("#investor-detail h3").forEach((heading, index) => {
    heading.textContent = labels.headings[index] || heading.textContent;
  });
  document.querySelectorAll("#investor-detail article").forEach((article, articleIndex) => {
    article.querySelectorAll("li").forEach((li, liIndex) => {
      li.textContent = labels.lists[articleIndex]?.[liIndex] || li.textContent;
    });
  });
}

function applyLanguage() {
  const text = uiText[language];
  const labels = labelSets[language];
  document.documentElement.lang = language === "zh" ? "zh-CN" : "en";
  document.body.classList.toggle("zh-mode", language === "zh");
  byId("language-toggle").textContent = text.toggle;
  setTexts(text.selectors);
  syncBilingualVisibility();
  setCollectionText(".checklist li", labels.checkItems);
  setCollectionText(".chip", labels.chips);
  setCollectionText("th", labels.tableHeaders);
  setCollectionText(".facts dt", labels.factLabels);
  setCollectionText(".theme-card", labels.investorButtons);
  setInvestorDetail(labels.investorDetail);
  byId("suburb").placeholder = language === "zh" ? "例如 Oakleigh" : "Oakleigh";
  byId("address").placeholder = language === "zh" ? "例如 1 Main Street, Oakleigh" : "e.g. 1 Main Street, Oakleigh";
  byId("lead-email").placeholder = language === "zh" ? "you@example.com" : "you@example.com";
  byId("lead-name").placeholder = language === "zh" ? "你的姓名" : "Your name";
  byId("lead-phone").placeholder = language === "zh" ? "下载 PDF 时需要" : "For PDF download";
  var existingLink = byId("existing-unlock-link");
  if (existingLink) {
    // Phase 2B: Only show price when payments enabled
    if (paymentsEnabled === true) {
      existingLink.textContent = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
    } else {
      existingLink.textContent = language === "zh"
        ? "免费注册后查看 Future Score、关键机会、主要风险和样本可比销售。"
        : "Free registration unlocks Future Score, key opportunities, key risks and sample comparable evidence. Paid full reports are separate.";
    }
  }
  // Phase 1E3D-1A: Also update i18n for unlock button text
  var unlockBtn2 = byId("unlock-report");
  if (unlockBtn2) {
    // Phase 2B: Only show price when payments enabled
    if (paymentsEnabled === true) {
      unlockBtn2.textContent = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
    } else {
      unlockBtn2.textContent = language === "zh" ? "免费注册解锁增强摘要" : "Register Free to Unlock Enhanced Summary";
    }
  }
  byId("manual-data-notes").placeholder =
    language === "zh"
      ? "例如：产权确认土地面积，厨房翻新，街道安静较宽，没有明显地役权。"
      : "Example: title confirms land size, renovated kitchen, quiet wide street, no visible easement.";
  // 免责声明语言切换
  document.querySelectorAll('.footer-disclaimer').forEach(el => {
    el.style.display = el.getAttribute('lang') === (language === 'zh' ? 'zh' : 'en') ? '' : 'none';
  });
  renderValuation(currentValuation);
  if (activeInvestorTheme) renderInvestorTheme(activeInvestorTheme);
}

// ── Registered-tier card rendering ──

/** Show and populate the three registered-tier cards. */
function renderRegisteredTierCards(data, language) {
  var sectionEl = byId("registered-tier-section");
  if (sectionEl) { sectionEl.classList.remove("hidden"); }

  // 1. Median price trend
  var trendEl = byId("registered-trend");
  if (trendEl && data.medianPrice != null) {
    trendEl.classList.remove("hidden");
    var valEl = byId("trend-value");
    if (valEl) {
      valEl.textContent = "$" + Number(data.medianPrice).toLocaleString("en-AU");
    }
  }

  // 2. School zones
  var schoolsEl = byId("registered-schools");
  if (schoolsEl && data.schools && data.schools.length > 0) {
    schoolsEl.classList.remove("hidden");
    var bodyEl = byId("schools-body");
    if (bodyEl) {
      var html = "";
      for (var si = 0; si < data.schools.length; si++) {
        var s = data.schools[si];
        var metaParts = [];
        if (s.sector) metaParts.push(s.sector);
        if (s.type) metaParts.push(s.type);
        var meta = metaParts.join(" · ");
        var icseaStr = s.icsea != null ? "ICSEA: " + s.icsea : "";
        var enrolledStr = s.enrolled != null ? "Enrolled: " + Number(s.enrolled).toLocaleString("en-AU") : "";
        html += "<div class=\"school-item\">";
        html += "<div class=\"school-name\">" + (s.name || "-") + "</div>";
        html += "<div class=\"school-meta\">" + meta + "</div>";
        if (icseaStr || enrolledStr) {
          html += "<div class=\"school-meta\">";
          if (icseaStr) html += icseaStr;
          if (icseaStr && enrolledStr) html += " · ";
          if (enrolledStr) html += enrolledStr;
          html += "</div>";
        }
        html += "</div>";
      }
      bodyEl.innerHTML = html;
    }
  }

  // 3. Opportunity preview
  var oppEl = byId("registered-opportunities");
  if (oppEl && data.opportunityPreview && data.opportunityPreview.opportunities && data.opportunityPreview.opportunities.length > 0) {
    oppEl.classList.remove("hidden");
    var oppBodyEl = byId("opportunities-body");
    if (oppBodyEl) {
      var html = "";
      var opps = data.opportunityPreview.opportunities;
      for (var oi = 0; oi < opps.length; oi++) {
        var o = opps[oi];
        var priceStr = o.medianHousePrice != null
          ? "$" + Number(o.medianHousePrice).toLocaleString("en-AU")
          : "";
        var growthStr = o.growth1y != null
          ? (o.growth1y >= 0 ? "+" : "") + Number(o.growth1y).toFixed(1) + "% 1yr"
          : "";
        var yieldStr = o.grossYield != null
          ? Number(o.grossYield).toFixed(1) + "% yield"
          : "";
        html += "<div class=\"opp-preview-card\">";
        html += "<h3>" + (o.suburb || "-") + "</h3>";
        html += "<div class=\"opp-preview-desc\">";
        html += (o.type || "Balanced");
        if (priceStr) html += " · " + priceStr;
        html += "</div>";
        if (growthStr || yieldStr) {
          html += "<div class=\"opp-preview-mini-list\">";
          if (growthStr) html += "<span>" + growthStr + "</span>";
          if (yieldStr) html += "<span>" + yieldStr + "</span>";
          html += "</div>";
        }
        html += "</div>";
      }
      oppBodyEl.innerHTML = html;
    }
  }
}


/**
 * Render suburb fundamentals as structured data cards. */
function renderSuburbFundamentals(suburbData, lang) {
  var listEl = byId("suburb-list");
  if (!listEl) return;
  listEl.innerHTML = "";

  var isZh = lang === "zh";

  function addItem(label, value) {
    if (value == null || value === "" || value === "—" || value === "-") return;
    var li = document.createElement("li");
    li.style.cssText = "padding: 8px 0; border-bottom: 1px solid #f0f0f0;";
    li.innerHTML = "<strong style=\"display:block;font-size:12px;color:#667;text-transform:uppercase;letter-spacing:0.3px;margin-bottom:2px;\">" + label + "</strong>" +
      "<span style=\"font-size:14px;font-weight:500;\">" + value + "</span>";
    listEl.appendChild(li);
  }

  if (suburbData && typeof suburbData === "object" && !Array.isArray(suburbData)) {
    if (suburbData.housingMix) {
      var mix = suburbData.housingMix;
      var parts = [];
      if (mix.detached != null) parts.push(mix.detached + "% detached");
      if (mix.flat != null) parts.push(mix.flat + "% flats");
      if (mix.semiDetached != null) parts.push(mix.semiDetached + "% semi");
      if (parts.length) addItem(isZh ? "住房结构" : "Housing mix", parts.join(" · "));
    }
    if (suburbData.familyDwellings != null) {
      addItem(isZh ? "家庭住宅（3+卧室）" : "Family dwellings (3+ BR)", suburbData.familyDwellings + "%");
    }
    if (suburbData.occupancy != null) {
      addItem(isZh ? "平均入住率" : "Avg occupancy", suburbData.occupancy + " per dwelling");
    }
    if (suburbData.unemployment != null) {
      addItem(isZh ? "失业率" : "Unemployment rate", suburbData.unemployment + "%");
    }
    if (suburbData.vacancyRate != null) {
      addItem(isZh ? "空置率" : "Vacancy rate", suburbData.vacancyRate + "%");
    }
    if (suburbData.growth1y != null) {
      var sign = suburbData.growth1y >= 0 ? "+" : "";
      addItem(isZh ? "1年价格涨幅" : "1-year growth", sign + suburbData.growth1y + "%");
    }
    if (suburbData.growth3y != null) {
      var sign3 = suburbData.growth3y >= 0 ? "+" : "";
      addItem(isZh ? "3年价格涨幅" : "3-year growth", sign3 + suburbData.growth3y + "%");
    }
    if (suburbData.growth5y != null) {
      var sign5 = suburbData.growth5y >= 0 ? "+" : "";
      addItem(isZh ? "5年价格涨幅" : "5-year growth", sign5 + suburbData.growth5y + "%");
    }
  } else if (Array.isArray(suburbData) && suburbData.length) {
    // Fallback for old format (array of strings)
    suburbData.forEach(function(item) {
      var li = document.createElement("li");
      li.textContent = item;
      li.style.cssText = "padding: 4px 0; font-size: 14px;";
      listEl.appendChild(li);
    });
  }

  if (!listEl.children.length) {
    var emptyLi = document.createElement("li");
    emptyLi.textContent = isZh ? "数据待更新" : "Data pending";
    emptyLi.style.cssText = "padding: 12px 0; color: #889994; font-size: 14px;";
    listEl.appendChild(emptyLi);
  }
}

/** Hide all registered-tier cards (used on free tier or when data unavailable). */
function hideRegisteredTierCards() {
  var sectionEl = byId("registered-tier-section");
  if (sectionEl) { sectionEl.classList.add("hidden"); }
  ["registered-trend", "registered-schools", "registered-opportunities"].forEach(function(id) {
    var el = byId(id);
    if (el) el.classList.add("hidden");
  });
}

function renderLoanScenario() {
  const value = currentValuation.midpointValue;
  const maxLoan = value * selectedLvr;
  const equity = value - maxLoan;
  byId("selected-lvr").textContent = `${Math.round(selectedLvr * 100)}%`;
  byId("max-loan").textContent = formatMoney(maxLoan);
  byId("required-equity").textContent = formatMoney(equity);
  document.querySelectorAll(".lvr").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.lvr) === selectedLvr);
  });
}

function renderLockState() {
  const locked = !unlocked;
  byId("locked-strip").classList.toggle("hidden", !locked);
  byId("investor-lock").classList.toggle("hidden", !locked);
  byId("investor-detail").classList.toggle("hidden", locked);
  byId("report-guide").classList.toggle("hidden", locked);
  document.querySelectorAll(".detail-panel").forEach((panel) => {
    panel.classList.toggle("unlocked", !locked);
  });

  /* Render locked preview CTA with chapter list if available */
  var lockedPreview = currentValuation && currentValuation.lockedPreview;
  var lockedPreviewEl = byId("locked-preview-cta");
  if (lockedPreview && lockedPreview.chapters && lockedPreview.chapters.length && locked) {
    if (lockedPreviewEl) {
      // Phase 1E3D-2-F: Override CTA text when a valid draft token exists
      var hasDraftWithToken = currentReportDraft && currentReportDraft.token;
      var draftValid = false;
      if (hasDraftWithToken) {
        if (currentReportDraft.expiresAt) {
          draftValid = new Date(currentReportDraft.expiresAt) > new Date();
        } else {
          draftValid = true;
        }
      }
      // Phase 2: Three-tier locked preview CTA
      // Fail-closed: only show $3.99 when paymentsEnabled === true
      var isRegd = !!getLeadContactId();
      if (paymentsEnabled && draftValid) {
        // Paid user: show price (flow-through for when payments go live)
        lockedPreview = JSON.parse(JSON.stringify(lockedPreview));
        lockedPreview.cta = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
        // Keep price/terms as-is (they already show $3.99)
      } else if (paymentsEnabled) {
        // Payment mode but no draft yet
        lockedPreview.cta = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
      } else if (isRegd) {
        // Registered user, payments disabled: show registration complete, no price
        lockedPreview = JSON.parse(JSON.stringify(lockedPreview));
        lockedPreview.cta = language === "zh" ? "查看完整报告" : "View Full Report";
        lockedPreview.price = "";
        lockedPreview.priceLabel = "";
        lockedPreview.terms = "";
      } else {
        // Free tier, payments disabled: hide locked preview entirely
        lockedPreviewEl.classList.add("hidden");
        return;
      }
      var ctaHtml = renderLockedPreviewHTML(lockedPreview);
      lockedPreviewEl.innerHTML = ctaHtml;
      lockedPreviewEl.classList.remove("hidden");
    }
  } else if (lockedPreviewEl) {
    lockedPreviewEl.classList.add("hidden");
  }
}

function renderLockedPreviewHTML(lockedPreview) {
  var lang = typeof language !== "undefined" ? language : "en";
  var isZh = lang === "zh";
  var chapters = lockedPreview.chapters || [];
  var price = lockedPreview.price !== undefined && lockedPreview.price !== null ? lockedPreview.price : "AUD $3.99";
  var priceLabel = lockedPreview.priceLabel !== undefined && lockedPreview.priceLabel !== null ? lockedPreview.priceLabel : "Introductory Offer";
  var cta = lockedPreview.cta || "Unlock Full Valuation Report";
  var terms = lockedPreview.terms !== undefined && lockedPreview.terms !== null ? lockedPreview.terms : "One-time payment. PDF download included.";

  var html = '<div class="locked-preview-inner" style="border:2px dashed #dbe2de;border-radius:12px;padding:24px;margin:20px 0;background:#f8faf9;">';
  html += '<h3 style="margin-top:0;color:#17211d;">' + (isZh ? '完整报告章节预览' : 'Full Report Preview') + '</h3>';
  html += '<p style="color:#66736d;font-size:0.9rem;margin-bottom:16px;">' + (isZh ? '以下内容包含在完整估值报告中：' : 'The full valuation report includes:') + '</p>';
  html += '<div style="display:flex;flex-direction:column;gap:12px;">';
  chapters.forEach(function(ch) {
    html += '<div style="background:white;border:1px solid #eef2f0;border-radius:8px;padding:12px 16px;">';
    html += '<strong style="color:#0d6b57;font-size:0.9rem;">' + ch.title + '</strong>';
    if (ch.teaser) html += '<p style="margin:4px 0 0;font-size:0.8rem;color:#66736d;">' + ch.teaser + '</p>';
    html += '</div>';
  });
  html += '</div>';
  html += '<div style="margin-top:20px;text-align:center;">';
  if (price && price.length > 0) {
    html += '<p style="font-size:1.2rem;font-weight:700;color:#17211d;margin-bottom:4px;">' + price + '</p>';
    if (priceLabel && priceLabel.length > 0) {
      html += '<p style="font-size:0.8rem;color:#0d6b57;font-weight:600;margin:0 0 12px;">' + priceLabel + '</p>';
    }
  }
  html += '<button id="locked-preview-cta-btn" onclick="window.scrollTo({top:document.querySelector(\'.lead-panel\')?.offsetTop || 0,behavior:\'smooth\'})" style="background:#0d6b57;color:white;border:none;border-radius:8px;padding:12px 24px;font-weight:600;font-size:1rem;cursor:pointer;">' + cta + '</button>';
  if (terms && terms.length > 0) {
    html += '<p style="font-size:0.7rem;color:#889994;margin-top:8px;">' + terms + '</p>';
  }
  html += '</div></div>';
  return html;
}

function scrollToSection(selector) {
  const target = document.querySelector(selector);
  if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showReportGuideModal() {
  const modal = byId("report-guide-modal");
  if (typeof modal.showModal === "function" && !modal.open) modal.showModal();
}

function showPdfRequirementsModal() {
  const modal = byId("pdf-requirements-modal");
  if (typeof modal.showModal === "function" && !modal.open) modal.showModal();
}

function renderInvestorTheme(themeKey) {
  const theme = investorThemes[language][themeKey];
  if (!theme) return;
  activeInvestorTheme = themeKey;
  byId("investor-theme-title").textContent = theme.title;
  byId("investor-theme-copy").textContent = theme.copy;
  setList("investor-theme-list", [...theme.points, theme.consult]);
  const listItems = byId("investor-theme-list").querySelectorAll("li");
  listItems[listItems.length - 1]?.classList.add("consult-line");
  byId("investor-theme-detail").classList.remove("hidden");
  document.querySelectorAll(".theme-card").forEach((button) => {
    button.classList.toggle("active", button.dataset.theme === themeKey);
  });
}

function leadNotificationKey(lead) {
  return `${lead.email.toLowerCase()}::${lead.address.toLowerCase()}::${lead.eventType}`;
}

function hasLeadNotificationBeenSent(lead) {
  const key = leadNotificationKey(lead);
  if (sentLeadNotificationKeys.has(key)) return true;
  try {
    return localStorage.getItem(`aushomevalue-notified::${key}`) === "1";
  } catch {
    return false;
  }
}

function markLeadNotificationSent(lead) {
  const key = leadNotificationKey(lead);
  sentLeadNotificationKeys.add(key);
  try {
    localStorage.setItem(`aushomevalue-notified::${key}`, "1");
  } catch {
    // Ignore localStorage failures; in-memory tracking still prevents repeats in the same session.
  }
}

function formatVisitorRegion(leadRecord = {}) {
  return [leadRecord.ip_city, leadRecord.ip_region, leadRecord.ip_country].filter(Boolean).join(", ") || "Unavailable";
}

function sanitizePdfText(value) {
  return String(value ?? "")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfText(value) {
  return sanitizePdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapPdfLine(text, maxChars = 88) {
  const words = sanitizePdfText(text).split(" ").filter(Boolean);
  const lines = [];
  let line = "";
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  });
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function addReportSection(lines, title, items = []) {
  lines.push({ text: title, size: 14, bold: true, gapBefore: 12, gapAfter: 4 });
  items.forEach((item) => {
    if (Array.isArray(item)) {
      const [label, value] = item;
      lines.push({ text: `${label}: ${value}`, size: 10.5 });
    } else {
      lines.push({ text: item, size: 10.5 });
    }
  });
}

function buildDetailedReportLines() {
  const evidence = currentValuation.evidenceSummary || uploadedEvidenceSummary;
  const builtForm = currentValuation.builtFormVerification || buildBuiltFormVerification(currentValuation);
  const generatedAt = new Date().toLocaleString("en-AU", { timeZone: "Australia/Melbourne" });
  const recipientName = byId("lead-name").value.trim() || "Not supplied";
  const selectedPropertyType = document.querySelector(".chip.active")?.dataset.type || currentValuation.type;
  const loanValue = Number.isFinite(currentValuation.midpointValue)
    ? formatMoney(currentValuation.midpointValue * selectedLvr)
    : "Manual review";
  const equityValue = Number.isFinite(currentValuation.midpointValue)
    ? formatMoney(currentValuation.midpointValue * (1 - selectedLvr))
    : "Manual review";
  const comparableLines = currentValuation.comparables.length
    ? currentValuation.comparables.map((row) => `${row[0]} | ${row[1]} | ${row[2]} | ${row[3]}`)
    : ["No relevant comparable evidence has been attached yet. The estimate should wait for public-data collection or manual review."];
  const welcomeName = recipientName === "Not supplied" ? "there" : recipientName;

  const investorThemeLines = Object.values(investorThemes.en).flatMap((theme) => [
    `${theme.title}: ${theme.copy}`,
    ...theme.points.map((point) => `- ${point}`),
    `- ${theme.consult}`
  ]);
  const lines = [
    { text: "AusHomeValue Property Valuation Report", size: 20, bold: true, gapAfter: 4 },
    { text: "A practical property note prepared from your website search, uploaded evidence and valuation model checks.", size: 10.5, gapAfter: 12 }
  ];

  addReportSection(lines, "Welcome", [
    `Dear ${welcomeName},`,
    "Thank you for visiting AusHomeValue and taking the time to explore this property with us. Our purpose is simple: to make property research, investment and finance feel clearer, more structured and more useful before you make a decision.",
    "A property is never just one number. It is a combination of recent sales evidence, street quality, land and title details, planning potential, local fundamentals, lending context and the information you can provide from the ground. This report brings those items together in one place so you can see what supports the estimate, what still needs checking and what may change the result.",
    "If anything in this report looks incomplete, unclear or different from what you know about the property, we welcome your feedback. Extra documents, photos, planning notes, agent feedback or local observations can all help us improve the analysis."
  ]);

  addReportSection(lines, "1. Executive valuation summary", [
    ["Generated at", `${generatedAt} Melbourne time`],
    ["Property address", currentValuation.address],
    ["State / territory", currentValuation.propertyState || "Not supplied"],
    ["Suburb", currentValuation.propertySuburb || "Not supplied"],
    ["Property type", selectedPropertyType],
    ["Estimated value range", currentValuation.value],
    ["Estimated midpoint", currentValuation.midpoint],
    ["Confidence", currentValuation.confidence],
    ["Selected LVR scenario", `${Math.round(selectedLvr * 100)}%`],
    ["Indicative maximum loan", loanValue],
    ["Required equity before costs", equityValue]
  ]);

  addReportSection(lines, "2. How to read this estimate", [
    "- Treat this report as a practical starting point for property research, not a formal valuation.",
    "- The estimate is easier to rely on when recent comparable sales, property condition, title information and planning context all point in the same direction.",
    "- Where information is missing or uncertain, the report highlights what should be checked next instead of overstating certainty.",
    "- Additional title documents, photos, floorplans, leases or inspection notes can help refine the review."
  ]);

  addReportSection(lines, "3. Valuation rationale", currentValuation.reasons.map((reason) => `- ${reason}`));
  addReportSection(
    lines,
    "4. Uploaded evidence review",
    evidence.length
      ? evidence.map((item) => `- ${item}`)
      : ["- No uploaded evidence has been applied. Title, Section 32, planning notes, current photos and street checks would improve confidence."]
  );

  addReportSection(lines, "5. Comparable sales and adjustment notes", [
    ...comparableLines.map((item) => `- ${item}`),
    "- Adjustment note: recent same-type sales are compared against land size, building profile, condition, street quality, location convenience and settlement recency.",
    "- If the subject property has stronger evidence than a comparable, the model may support an uplift. If title, planning or condition remains unclear, confidence is held back."
  ]);

  addReportSection(lines, "6. Current property form check", [
    ["Current form used", builtForm.currentForm],
    ["Important note", builtForm.summary],
    ["Older record risk", builtForm.legacyRisk],
    ["Recommended confirmation", builtForm.action]
  ]);

  addReportSection(lines, "7. Micro-location and street checks", [
    ["Street rank", currentValuation.location.rank],
    ["Street type", currentValuation.location.type],
    ["Amenity access", currentValuation.location.amenity],
    ["Parking pressure", currentValuation.location.parking],
    ["Street length / access logic", "Review access to connecting roads, turning direction, local traffic flow and whether the street feels like a quiet residential pocket or a through-road."],
    ["Street trees / presentation", "Tree canopy, frontage rhythm and neighbouring presentation are treated as qualitative micro-location signals."]
  ]);

  addReportSection(lines, "8. Suburb fundamentals", [
    ...currentValuation.suburb.map((item) => `- ${item}`),
    "- Suburb review considers household demand, access to employment, schools, transport, retail, medical and comparison suburbs.",
    "- ABS Census, QuickStats, DataPacks and SEIFA should be used for structured public suburb research, including income, employment, occupation, household mix, dwelling mix, owner/renter ratio and socio-economic indexes.",
    "- ABS data explains suburb fundamentals and demand quality; it should support, not replace, recent comparable sales as the price anchor."
  ]);

  const planningLabels = currentValuation.planningLabels?.en || ["Land source", "Granny flat potential", "Approval certainty"];
  addReportSection(lines, "9. Planning, title and property-specific potential", [
    [planningLabels[0], currentValuation.planning.landSource],
    [planningLabels[1], currentValuation.planning.granny],
    [planningLabels[2], currentValuation.planning.approval],
    ["Council planning check", "A production workflow should cross-check zoning, overlays, covenants, easements, neighbourhood character controls and nearby built form."],
    ["Neighbouring height / built form", "Nearby property height and development pattern can support or constrain planning potential assumptions."],
    ["Manual title requirement", "Title search and title plan remain authoritative where portal land size or property configuration is inconsistent."]
  ]);

  addReportSection(lines, "10. Loan / LVR scenario", [
    ["Selected LVR", `${Math.round(selectedLvr * 100)}%`],
    ["Indicative maximum loan", loanValue],
    ["Required equity before costs", equityValue],
    "This is not a loan approval or borrowing capacity assessment. Actual lending depends on lender policy, income, expenses, credit history and full application review."
  ]);

  addReportSection(lines, "11. Investor Hub themes", investorThemeLines);

  addReportSection(lines, "12. How to use this report", [
    "- Start with the executive valuation summary, then read the comparable sales and uploaded evidence review to understand what supports the range.",
    "- Treat the current property form, micro-location and planning sections as a checklist for what should be confirmed before making a decision.",
    "- If you have additional documents, photos, agent feedback, lease details or planning correspondence, send them through and the case can be reviewed again.",
    "- If you want to discuss lending, investment finance, private credit or next steps, contact AusHomeValue by WeChat QR code or email."
  ]);

  addReportSection(lines, "13. Missing checks and next actions", [
    "- Confirm title search, title plan and Section 32 with authoritative documents.",
    "- Review current property condition, renovation quality and visible defects.",
    "- Confirm planning overlays, easements, covenants and council constraints.",
    "- Use recent settled sales within the suburb and same property type to update the comparable anchor.",
    "- Contact AusHomeValue by WeChat QR code or email info@aushomevalue.com.au for a case review."
  ]);

  addReportSection(lines, "Conclusion", [
    "Thank you again for using AusHomeValue. We hope this report gives you a clearer starting point, not just a price range, but a map of the evidence behind it.",
    "If you have questions, corrections or extra information, please contact us. Property analysis improves when the public data, professional judgement and client-supplied evidence are brought together carefully.",
    "Contact email: info@aushomevalue.com.au",
    "WeChat / QR code: please scan the AusHomeValue WeChat QR code shown in the contact section or marketing material.",
    "For property, lending, investment finance or private credit questions, please send the address and any supporting material so we can review the case properly."
  ]);

  addReportSection(lines, "Important disclaimer", [
    "This preliminary report is based on public information, available comparable evidence and client-supplied material where provided.",
    "It is not a formal valuation, credit assessment, financial product advice or legal/planning advice.",
    "Any investment, lending or acquisition decision should be reviewed with appropriately licensed professionals."
  ]);

  return lines;
}

function createPdfDocument(lineItems) {
  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 48;
  const marginTop = 58;
  const marginBottom = 52;
  const contentWidthChars = 92;
  const pages = [];
  let page = [];
  let y = marginTop;

  function newPage() {
    if (page.length) pages.push(page);
    page = [];
    y = marginTop;
  }

  lineItems.forEach((item) => {
    const size = item.size || 10.5;
    const lineHeight = size + 4;
    const gapBefore = item.gapBefore || 0;
    const gapAfter = item.gapAfter || 0;
    const wrapped = wrapPdfLine(item.text, item.size >= 14 ? 62 : contentWidthChars);
    const needed = gapBefore + wrapped.length * lineHeight + gapAfter;
    if (y + needed > pageHeight - marginBottom) newPage();
    y += gapBefore;
    wrapped.forEach((text) => {
      page.push({ text, x: marginX, y, size, bold: item.bold });
      y += lineHeight;
    });
    y += gapAfter;
  });
  if (page.length) pages.push(page);

  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length;
  };
  const fontRegular = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontBold = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pageRefs = [];

  pages.forEach((items, pageIndex) => {
    const commands = [
      "BT",
      `/F2 9 Tf 48 ${pageHeight - 34} Td (${escapePdfText("AusHomeValue | Property Valuation Report")}) Tj`,
      `/F1 8 Tf 410 ${pageHeight - 34} Td (${escapePdfText(`Page ${pageIndex + 1} of ${pages.length}`)}) Tj`,
      "ET"
    ];
    items.forEach((item) => {
      commands.push("BT");
      commands.push(`/${item.bold ? "F2" : "F1"} ${item.size} Tf`);
      commands.push(`${item.x} ${pageHeight - item.y} Td`);
      commands.push(`(${escapePdfText(item.text)}) Tj`);
      commands.push("ET");
    });
    commands.push("BT");
    commands.push(`/F1 8 Tf 48 28 Td (${escapePdfText("Generated by AusHomeValue. For general research only.")}) Tj`);
    commands.push("ET");
    const stream = commands.join("\n");
    const contentRef = addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageRef = addObject(`<< /Type /Page /Parent __PAGES__ /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentRef} 0 R >>`);
    pageRefs.push(pageRef);
  });

  const pagesRef = addObject(`<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`);
  const catalogRef = addObject(`<< /Type /Catalog /Pages ${pagesRef} 0 R >>`);
  pageRefs.forEach((ref) => {
    objects[ref - 1] = objects[ref - 1].replace("__PAGES__", `${pagesRef} 0 R`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogRef} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

async function sendLeadNotification(lead) {
  const response = await fetch("https://formsubmit.co/ajax/info@aushomevalue.com.au", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      _subject: `New AusHomeValue lead: ${lead.address}`,
      _template: "table",
      name: lead.name,
      email: lead.email,
      phone: lead.phone || "Not supplied",
      property_address: lead.address,
      property_suburb: lead.suburb || "Not supplied",
      property_state: lead.propertyState || "Not supplied",
      estimated_value: lead.value,
      confidence: lead.confidence,
      activity: lead.eventType === "pdf_download" ? "PDF download" : "Report unlock",
      visitor_region: lead.visitorRegion || "Unavailable",
      lead_score: lead.leadScore || "Pending",
      priority: lead.priority || "Pending",
      contact_consent: lead.consent ? "Yes" : "No",
      pdf_download: lead.pdfDownload ? "Yes" : "No",
      submitted_at: lead.createdAt
    })
  });

  if (!response.ok) throw new Error("Lead notification failed");
}

async function saveLeadToDatabase(lead) {
  const response = await fetch("/api/leads", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify({
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      contactConsent: lead.consent,
      pdfDownload: lead.pdfDownload,
      propertyAddress: lead.address,
      propertySuburb: lead.suburb,
      propertyState: lead.propertyState,
      propertyType: lead.propertyType,
      estimatedValue: lead.value,
      midpointValue: lead.midpointValue,
      confidence: lead.confidence,
      selectedLvr: lead.selectedLvr,
      language: lead.language,
      eventType: lead.eventType,
      analysis: lead.analysis
    })
  });

  if (!response.ok) throw new Error("Lead database save failed");
  return response.json();
}

async function saveLead({ pdfDownload = false } = {}) {
  const email = byId("lead-email").value.trim();
  const name = byId("lead-name").value.trim();
  const phone = byId("lead-phone").value.trim();
  const consent = byId("lead-consent").checked;
  const message = byId("lead-message");

  if (!email || !name) {
    message.textContent =
      language === "zh" ? "解锁完整报告需要填写邮箱和姓名。" : "Email and name are required to unlock the full report.";
    return false;
  }

  if (pdfDownload && !phone) {
    message.textContent =
      language === "zh"
        ? "下载 PDF 前需要填写电话号码；无需勾选可选营销同意。"
        : "A phone number is required before PDF download; optional marketing consent is not required.";
    return false;
  }

  const lead = {
    email,
    name,
    phone,
    consent,
    pdfDownload,
    address: currentValuation.address,
    suburb: currentValuation.propertySuburb || getEnteredSuburb(),
    propertyState: currentValuation.propertyState || getSelectedState(),
    value: currentValuation.value,
    midpointValue: currentValuation.midpointValue,
    confidence: currentValuation.confidence,
    propertyType: document.querySelector(".chip.active")?.dataset.type || currentValuation.type,
    selectedLvr: Math.round(selectedLvr * 100),
    language,
    eventType: pdfDownload ? "pdf_download" : "report_unlock",
    analysis: {
      reasons: currentValuation.reasons,
      comparables: currentValuation.comparables,
      location: currentValuation.location,
      suburb: currentValuation.suburb,
      propertySuburb: currentValuation.propertySuburb || getEnteredSuburb(),
      propertyState: currentValuation.propertyState || getSelectedState(),
      planning: currentValuation.planning,
      builtFormVerification: currentValuation.builtFormVerification || buildBuiltFormVerification(currentValuation),
      evidenceSummary: currentValuation.evidenceSummary || uploadedEvidenceSummary
    },
    createdAt: new Date().toISOString()
  };

  let stored = false;
  let notified = false;
  let savedLead = null;
  try {
    const databaseResult = await saveLeadToDatabase(lead);
    savedLead = databaseResult.lead || null;
    lead.visitorRegion = formatVisitorRegion(savedLead);
    lead.leadScore = savedLead?.lead_score;
    lead.priority = savedLead?.priority;
    lead.shouldSendNotification = databaseResult.notification?.should_send !== false;
    stored = true;
    /* Persist email so page reload can restore unlocked state */
    try { localStorage.setItem("aushomevalue.reg.email", JSON.stringify(email)); } catch(e) {}
    /* Phase 1B: No longer writes lead.unlocked.v2 — using signed tokens via opportunity-gate.js */
  } catch (error) {
    console.error(error);
  }

  try {
    if (stored && lead.shouldSendNotification && !hasLeadNotificationBeenSent(lead)) {
      await sendLeadNotification(lead);
      markLeadNotificationSent(lead);
      notified = true;
    }
  } catch (error) {
    console.error(error);
  }

  message.textContent = stored
    ? pdfDownload
      ? language === "zh"
        ? "PDF 信息已记录，客户资料已保存。"
        : "PDF details captured. Customer record saved."
      : language === "zh"
        ? "完整报告已解锁，客户资料已保存。"
        : "Full report unlocked. Customer record saved."
    : language === "zh"
      ? "暂时无法保存客户资料，请稍后再试。"
      : "Customer details could not be saved. Please try again later.";

  if (stored && lead.shouldSendNotification && !notified && !hasLeadNotificationBeenSent(lead)) {
    console.warn("Customer record saved, but lead notification email failed.");
  }
  return stored;
}

async function downloadDemoReport() {
  // Phase 2: Registered-tier simple PDF report
  var msgEl = byId("lead-message");
  if (!unlocked) {
    if (msgEl) msgEl.textContent = language === "zh" ? "请先注册以获取报告摘要。" : "Please register to access the report summary.";
    return;
  }
  var leadContactId = getLeadContactId();
  if (!leadContactId) {
    if (msgEl) msgEl.textContent = language === "zh" ? "Session expired, please re-register." : "Session expired, please re-register.";
    return;
  }
  if (msgEl) msgEl.textContent = language === "zh" ? "正在生成报告……" : "Generating report…";
  try {
    var body = { leadContactId: leadContactId };
    if (currentValuation) {
      body.address = currentValuation.address;
      body.suburb = currentValuation.propertySuburb || "";
      body.state = currentValuation.propertyState || "VIC";
      body.propertyType = currentValuation.type || "house";
    }
    var response = await fetch("/api/simple-report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      var result = await response.json().catch(function() { return {}; });
      throw new Error(result.error || "Server error");
    }
    var html = await response.text();
    // Open in new tab for printing/saving as PDF
    // Phase 2B: Navigate in-page instead of window.open for security
    var blob = new Blob([html], { type: "text/html" });
    var url = URL.createObjectURL(blob);
    window.location.assign(url);
    setTimeout(function() { URL.revokeObjectURL(url); }, 30000);
    if (msgEl) msgEl.textContent = "";
  } catch (err) {
    console.error("PDF download error:", err);
    if (msgEl) msgEl.textContent = language === "zh" ? "生成失败，请稍后重试。" : "Failed to generate. Please try again.";
  }
}

byId("start-valuation").addEventListener("click", async () => {
  // Phase 1E3D-1A: Cancel any pending checkout when new valuation starts
  cancelCheckoutRequest();
  // Also clear draft token — new valuation may overwrite it
  currentReportDraft = null;
  hasValuationResult = false;
  updatePurchaseButton();

  const button = byId("start-valuation");
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = language === "zh" ? "正在核验公开数据…" : "Checking public evidence…";

  // Infer property type from address and auto-select matching chip
  // (only if user hasn't manually selected a different type recently)
  const { canonicalAddress, effectiveSuburb } = buildEnteredAddress();
  const inferredType = inferPropertyTypeFromAddress(canonicalAddress || byId("address").value);
  if (inferredType) {
    const currentActive = document.querySelector(".chip.active")?.dataset.type;
    // Only auto-select if user hasn't changed from the default (House)
    // or if the current selection is incompatible with the inferred type
    if (!currentActive || currentActive === "House" || currentActive === inferredType) {
      document.querySelectorAll(".chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.type === inferredType);
      });
    }
  }
  const selectedType = document.querySelector(".chip.active")?.dataset.type || "House";
  const selectedState = getSelectedState();

  const valuation = await runAddressValuation(
    canonicalAddress || byId("address").value,
    selectedType,
    selectedState,
    effectiveSuburb
  );
  document.body.classList.add("valuation-started");
  renderValuation(valuation);

  button.disabled = false;
  button.textContent = originalText;

  // Navigate to valuation section on desktop
  window.location.hash = "valuation";
  // Mobile: scroll to results
  if (window.matchMedia("(max-width: 680px)").matches) {
    setTimeout(() => scrollToSection(".mobile-value-card"), 100);
  }
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((item) => item.classList.remove("active"));
    chip.classList.add("active");
  });
});

document.querySelectorAll(".lvr").forEach((button) => {
  button.addEventListener("click", () => {
    selectedLvr = Number(button.dataset.lvr);
    renderLoanScenario();
  });
});



byId("language-toggle").addEventListener("click", () => {
  language = language === "en" ? "zh" : "en";
  try { localStorage.setItem("aushomevalue.language", language); } catch (e) {}
  applyLanguage();
});

// ── Phase 1E3D-1A: Purchase button & checkout ───────────────────────

/**
 * Update the purchase button state based on currentReportDraft validity.
 */
function updatePurchaseButton() {
  var btn = byId("unlock-report");
  if (!btn) return;
  var draftValid = false;
  if (currentReportDraft && currentReportDraft.token) {
    if (currentReportDraft.expiresAt) {
      var expires = new Date(currentReportDraft.expiresAt);
      draftValid = expires > new Date();
    } else {
      draftValid = true; // no expiry info means assume valid
    }
  }
  // Phase 2: Three-tier purchase button
  var pgIsRegd = !!getLeadContactId();
  var pgHasDraft = !!(currentReportDraft && currentReportDraft.token);
  if (!hasValuationResult) {
    btn.disabled = true;
    btn.setAttribute("aria-disabled", "true");
  } else if (!pgIsRegd) {
    // Free registration is available before the paid checkout layer.
    btn.disabled = false;
    btn.removeAttribute("aria-disabled");
  } else if (pgHasDraft && paymentsEnabled) {
    // Registered + draft + payments live: use draft validity for checkout.
    btn.disabled = !draftValid;
    btn.setAttribute("aria-disabled", draftValid ? "false" : "true");
  } else if (paymentsEnabled) {
    // Registered payment mode without a valid draft cannot proceed.
    btn.disabled = !draftValid;
    btn.setAttribute("aria-disabled", draftValid ? "false" : "true");
  } else if (pgIsRegd) {
    // Registered tier: button scrolls to registered insights
    btn.disabled = false;
    btn.removeAttribute("aria-disabled");
  } else {
    // Free tier: allow registration even when payments are disabled
    btn.disabled = false;
    btn.removeAttribute("aria-disabled");
  }
}

/**
 * Validate that a URL is a secure Stripe Checkout URL (white-list).
 * @param {string} urlStr
 * @returns {boolean}
 */
function isValidCheckoutUrl(urlStr) {
  try {
    var url = new URL(urlStr);
    return url.protocol === "https:" && url.hostname === "checkout.stripe.com";
  } catch (_) {
    return false;
  }
}

/**
 * Navigate to a checkout URL. Extracted so tests can replace the navigator.
 * @param {string} url - must already pass isValidCheckoutUrl
 */
window._navigateTo = function (url) {
  window.location.href = url;
};
var _navigateTo = window._navigateTo; // aliased for closure access below

/**
 * Get the stored lead contact id from localStorage, or null.
 */
function getLeadContactId() {
  try {
    var id = localStorage.getItem("aushomevalue.leadContactId");
    return id ? parseInt(id, 10) || null : null;
  } catch (_) {
    return null;
  }
}

function ensureCheckoutValueNote() {
  var modal = byId("checkout-modal");
  if (!modal) return;
  var productBox = byId("checkout-price-hint");
  productBox = productBox ? productBox.closest("div") : null;
  var modalContent = modal.querySelector(".modal-content");
  if (!modalContent || !productBox) return;

  var note = byId("checkout-value-note");
  if (!note) {
    note = document.createElement("div");
    note.id = "checkout-value-note";
    note.style.margin = "0 0 14px";
    note.style.padding = "14px 16px";
    note.style.background = "#f3f8f6";
    note.style.border = "1px solid #d9e7e1";
    note.style.borderRadius = "8px";
    note.style.color = "#42514b";
    note.style.fontSize = "0.92rem";
    note.style.lineHeight = "1.55";
    var title = document.createElement("strong");
    title.id = "checkout-value-note-title";
    var body = document.createElement("p");
    body.id = "checkout-value-note-body";
    body.style.margin = "6px 0 0";
    note.appendChild(title);
    note.appendChild(body);
    productBox.insertAdjacentElement("afterend", note);
  }

  var titleEl = byId("checkout-value-note-title");
  var bodyEl = byId("checkout-value-note-body");
  if (titleEl) {
    titleEl.textContent = language === "zh"
      ? "免费注册之后，$3.99 多了什么？"
      : "What changes after free registration?";
  }
  if (bodyEl) {
    bodyEl.textContent = language === "zh"
      ? "免费注册解锁增强摘要；一次性完整报告会补充完整可比成交表、估值方法说明、规划与分区信号、Future Outlook 解释和本房产的数据限制。"
      : "Registration unlocks the enhanced summary. The one-time report adds the full comparable-sales table, valuation methodology notes, planning and zoning signals, Future Outlook explanations and this property's data limitations.";
  }
}

/**
 * Submit lead consent (email + optional phone) to the backend.
 * Returns the leadContactId on success.
 */
async function submitLeadConsent(email, phone) {
  var nameEl = byId("lead-name");
  var consentEl = byId("lead-consent");
  var resp = await fetch("/api/lead-consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: email,
      phone: phone || null,
      name: nameEl ? nameEl.value.trim() : null,
      serviceConsent: true,
      marketingConsent: consentEl ? consentEl.checked === true : false
    })
  });
  var data = await resp.json();
  if (!data.ok || !data.leadContactId) {
    throw new Error(data.error || "REGISTRATION_FAILED");
  }
  try {
    localStorage.setItem("aushomevalue.leadContactId", String(data.leadContactId));
  } catch (_) {}
  return data.leadContactId;
}

/**
 * Open the checkout modal. Called from purchase button click.
 * Unregistered users always complete the free registration layer first.
 */
function openCheckoutModal() {
  if (!getLeadContactId()) {
    // ── Registration mode: gather consent instead of opening checkout ──
    var emailEl = byId("lead-email");
    var phoneEl = byId("lead-phone");
    var nameEl = byId("lead-name");
    var msgEl = byId("lead-message");
    var email = emailEl ? emailEl.value.trim() : "";
    var phone = phoneEl ? phoneEl.value.trim() : "";
    var name = nameEl ? nameEl.value.trim() : "";

    if (!email) {
      if (msgEl) msgEl.textContent = language === "zh" ? "请输入邮箱" : "Please enter your email";
      if (emailEl) emailEl.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (msgEl) msgEl.textContent = language === "zh" ? "邮箱格式不正确" : "Invalid email format";
      if (emailEl) emailEl.focus();
      return;
    }
    if (!name) {
      if (msgEl) msgEl.textContent = language === "zh" ? "请输入姓名，以便保存你的报告摘要。" : "Please enter your name so we can save your report summary.";
      if (nameEl) nameEl.focus();
      return;
    }

    var btn = byId("unlock-report");
    if (btn) { btn.disabled = true; btn.textContent = language === "zh" ? "生成增强摘要..." : "Preparing insights..."; }

    submitLeadConsent(email, phone).then(async function (contactId) {
      // Mark as unlocked globally so renderLockState shows detail-panels as openable
      unlocked = true;
      // Registration success — reload valuation to show registered-tier content
      if (currentValuation && currentValuation.address) {
        var addr = currentValuation.address;
        var type = currentValuation.type || "house";
        var state = currentValuation.propertyState || "VIC";
        var suburb = currentValuation.propertySuburb || "";
        var newValuation = await runAddressValuation(addr, type, state, suburb);
        // Re-render with updated data
        renderValuation(newValuation);
      }
      if (msgEl) msgEl.textContent = language === "zh" ? "增强摘要已解锁。" : "Enhanced summary unlocked.";
    }).catch(function (err) {
      if (msgEl) msgEl.textContent = language === "zh"
        ? "提交失败，请稍后重试"
        : "Submission failed. Please try again.";
      if (btn) { btn.disabled = false; btn.textContent = language === "zh" ? "免费注册解锁增强摘要" : "Register Free to Unlock Enhanced Summary"; }
    });
    return;
  }

  if (!paymentsEnabled) {
    // User is already registered — scroll to the registered-tier section
    var section = byId("registered-tier-section");
    if (section) {
      var top = section.offsetTop - 20;
      window.scrollTo({ top: top < 0 ? 0 : top, behavior: "smooth" });
    }
    return;
  }

  // ── Payment mode: open Stripe checkout modal ──
  var modal = byId("checkout-modal");
  if (!modal || typeof modal.showModal !== "function") return;
  ensureCheckoutValueNote();
  var addrEl = byId("checkout-address");
  if (addrEl && currentReportDraft) {
    addrEl.textContent = currentReportDraft.address || "";
  }
  var priceHintEl = byId("checkout-price-hint");
  if (priceHintEl) {
    priceHintEl.textContent = "AUD $3.99";
  }
  var msgEl = byId("checkout-message");
  if (msgEl) msgEl.textContent = "";
  var submitBtn = byId("checkout-submit");
  if (submitBtn) {
    submitBtn.disabled = false;
    submitBtn.textContent = language === "zh" ? "前往安全支付" : "Continue to Secure Checkout";
  }
  modal.showModal();
}

/**
 * Cancel any pending checkout request.
 */
function cancelCheckoutRequest() {
  // Bump generation so stale finally blocks become no-ops
  checkoutGeneration++;
  if (checkoutAbortController) {
    checkoutAbortController.abort();
    checkoutAbortController = null;
  }
  checkoutPending = false;
  window.checkoutPending = checkoutPending; // test reflection
}

/**
 * Handle the checkout form submission — POST /api/create-report-checkout
 */
async function handleCheckoutSubmit() {
  if (!paymentsEnabled) return;
  if (checkoutPending) return;

  // Generation guard: track which "generation" this request belongs to
  // so the finally of an older generation can't corrupt a newer one.
  var gen = ++checkoutGeneration;

  var email = byId("checkout-email").value.trim();
  var consentCheck = byId("checkout-consent");
  var msgEl = byId("checkout-message");
  var submitBtn = byId("checkout-submit");

  // ── Validate email ──
  if (!email || email.indexOf("@") < 1 || email.indexOf(".") < email.indexOf("@") + 2) {
    if (msgEl) msgEl.textContent = language === "zh" ? "请输入有效的邮箱地址。" : "Please enter a valid email address.";
    byId("checkout-email").focus();
    return;
  }

  // ── Validate service processing consent ──
  if (!consentCheck || !consentCheck.checked) {
    if (msgEl) msgEl.textContent = language === "zh" ? "请勾选服务处理授权。" : "Please confirm the service processing consent.";
    return;
  }

  // ── Validate draft token ──
  if (!currentReportDraft || !currentReportDraft.token) {
    if (msgEl) msgEl.textContent = language === "zh" ? "估值会话已过期，请重新搜索地址。" : "This valuation session is no longer valid. Please run a new valuation.";
    cancelCheckoutRequest();
    return;
  }

  // Mark pending, disable button
  checkoutPending = true;
  window.checkoutPending = checkoutPending; // test reflection
  if (submitBtn) submitBtn.disabled = true;
  if (msgEl) msgEl.textContent = "";

  // ── Create AbortController ──
  // Cancel any previous request WITHOUT resetting checkoutPending
  // (cancelCheckoutRequest also resets checkoutPending, so we inline the abort)
  if (checkoutAbortController) {
    checkoutAbortController.abort();
    checkoutAbortController = null;
  }
  checkoutAbortController = new AbortController();

  try {
    var response = await fetch("/api/create-report-checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      signal: checkoutAbortController.signal,
      body: JSON.stringify({
        email: email,
        reportDraftToken: currentReportDraft.token
      })
    });

    // ── Parse response ──
    var data;
    try {
      data = await response.json();
    } catch (_parseErr) {
      throw new Error("PARSE_FAILED");
    }

    // ── Success: has checkoutUrl ──
    if (data.ok && data.checkoutUrl) {
      if (!isValidCheckoutUrl(data.checkoutUrl)) {
        throw new Error("INVALID_CHECKOUT_URL");
      }
      // Navigate current window — guard: only one navigation per page load
      window._navigateTo(data.checkoutUrl);
      return;
    }

    // ── Already purchased (entitlement exists) ──
    if (data.ok && data.alreadyPurchased) {
      if (data.reportId) {
        window.location.href = "/report-success.html?report_id=" + encodeURIComponent(data.reportId);
        return;
      }
      // No reportId — still success but can't navigate directly
      if (msgEl) msgEl.textContent = language === "zh" ? "报告已解锁，即将跳转…" : "Report already unlocked, redirecting…";
      return;
    }

    // ── Payment awaiting entitlement ──
    if (data.error === "PAYMENT_AWAITING_ENTITLEMENT") {
      if (data.reportId) {
        window.location.href = "/report-success.html?report_id=" + encodeURIComponent(data.reportId);
        return;
      }
      if (msgEl) msgEl.textContent = language === "zh" ? "支付正在确认中，请稍后再试。" : "Payment is being confirmed. Please try again shortly.";
      return;
    }

    // ── Error mapping ──
    var errorMsg = handleCheckoutError(data.error);

    // DRAFT_EXPIRED / INVALID_DRAFT_TOKEN — disable purchase button
    if (data.error === "DRAFT_EXPIRED" || data.error === "INVALID_DRAFT_TOKEN") {
      currentReportDraft = null;
      updatePurchaseButton();
    }

    if (msgEl) msgEl.textContent = errorMsg;
  } catch (err) {
    if (err.name === "AbortError") {
      // Request cancelled — do nothing
      return;
    }
    if (err.message === "INVALID_CHECKOUT_URL") {
      if (msgEl) msgEl.textContent = language === "zh" ? "支付连接无效，请重试。" : "Invalid checkout URL. Please try again.";
    } else if (err.message === "PARSE_FAILED") {
      if (msgEl) msgEl.textContent = language === "zh" ? "服务器响应异常，请重试。" : "Unexpected server response. Please try again.";
    } else {
      if (msgEl) msgEl.textContent = language === "zh" ? "无法启动支付，请重试。" : "Unable to start checkout. Please try again.";
    }
  } finally {
    // Generation guard: if a newer request started, don't mutate state
    if (gen !== checkoutGeneration) return;
    checkoutPending = false;
    window.checkoutPending = checkoutPending; // test reflection
    if (checkoutAbortController) {
      checkoutAbortController = null;
    }
    if (submitBtn) submitBtn.disabled = false;
  }
}

/**
 * Map API error codes to user-facing messages (safe — never expose raw message).
 */
function handleCheckoutError(errCode) {
  switch (errCode) {
    case "INVALID_EMAIL":
      return language === "zh" ? "请输入有效的邮箱地址。" : "Please enter a valid email address.";
    case "INVALID_DRAFT_TOKEN":
    case "DRAFT_EXPIRED":
      return language === "zh" ? "估值会话已过期，请重新搜索地址。" : "This valuation session is no longer valid. Please run a new valuation.";
    case "REPORT_OWNER_CONFLICT":
      return language === "zh" ? "该报告已关联到另一个邮箱。" : "This report is linked to another email.";
    case "STRIPE_NOT_CONFIGURED":
      return language === "zh" ? "安全支付暂时不可用。" : "Secure checkout is temporarily unavailable.";
    case "CHECKOUT_CREATE_FAILED":
      return language === "zh" ? "无法启动支付，请重试。" : "Unable to start checkout. Please try again.";
    case "PAYMENT_AWAITING_ENTITLEMENT":
      return language === "zh" ? "支付正在确认中，请稍后再试。" : "Payment is being confirmed. Please try again shortly.";
    default:
      return language === "zh" ? "发生未知错误，请重试。" : "An unexpected error occurred. Please try again.";
  }
}

// Expose for testing
// Expose for testing
window.cancelCheckoutRequest = cancelCheckoutRequest;
window.handleCheckoutError = handleCheckoutError;
window.renderValuation = renderValuation;
window.handleCheckoutSubmit = handleCheckoutSubmit;
window.updatePurchaseButton = updatePurchaseButton;
window.openCheckoutModal = openCheckoutModal;
window.isValidCheckoutUrl = isValidCheckoutUrl;
window.runAddressValuation = runAddressValuation;
// Reflection-only — safe for tests; production code MUST NOT read/write window.checkoutPending
window.checkoutPending = false;
// _navigateTo already assigned at declaration site — no need to reassign here

// ── Wire up purchase button ──
var unlockBtn = byId("unlock-report");
if (unlockBtn) {
  // Disabled until a valuation result decides whether this is
  // free registration, paid checkout, or unavailable.
  unlockBtn.disabled = true;
  unlockBtn.setAttribute("aria-disabled", "true");
  // Phase 2B: Only show price when payments enabled
  if (paymentsEnabled === true) {
    unlockBtn.textContent = language === "zh" ? "解锁完整报告 — AUD $3.99" : "Unlock Full Report — AUD $3.99";
  } else {
    unlockBtn.textContent = language === "zh" ? "免费注册解锁增强摘要" : "Register Free to Unlock Enhanced Summary";
  }
  // Keyboard: Enter / Space
  unlockBtn.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!unlockBtn.disabled) openCheckoutModal();
    }
  });
  unlockBtn.addEventListener("click", function () {
    if (!unlockBtn.disabled) openCheckoutModal();
  });
}

// ── Wire up checkout modal ──
var checkoutModal = byId("checkout-modal");
if (checkoutModal) {
  // Close on cancel button
  var checkoutCancel = byId("checkout-cancel");
  if (checkoutCancel) {
    checkoutCancel.addEventListener("click", function () {
      cancelCheckoutRequest();
      checkoutModal.close();
    });
  }
  // Close on backdrop click
  checkoutModal.addEventListener("click", function (e) {
    if (e.target === checkoutModal) {
      cancelCheckoutRequest();
      checkoutModal.close();
    }
  });
  // Close on Esc
  checkoutModal.addEventListener("cancel", function () {
    cancelCheckoutRequest();
  });
  // Focus first input on open
  checkoutModal.addEventListener("close", function () {
    // Return focus to purchase button
    if (unlockBtn) unlockBtn.focus();
  });
}

// ── Wire up checkout submit ──
var checkoutSubmit = byId("checkout-submit");
if (checkoutSubmit) {
  checkoutSubmit.addEventListener("click", handleCheckoutSubmit);
}

// ── Wire up checkout email on Enter in the modal ──
var checkoutEmail = byId("checkout-email");
if (checkoutEmail) {
  checkoutEmail.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCheckoutSubmit();
    }
  });
}

/* Full report and PDF — Coming Soon only */
// existing-unlock-link is now a span — no longer needs click handler
// The purchase flow is triggered via #unlock-report button

const mobileBtn = byId("mobile-report-cta");
if (mobileBtn) {
  mobileBtn.addEventListener("click", () => {
    if (unlocked) {
      scrollToSection("#comparables");
      return;
    }
    // Payments disabled: this is the free registration step, not a paid report jump.
    if (!paymentsEnabled) {
      const layout = document.querySelector(".layout");
      if (layout) layout.classList.add("mobile-lead-open");
      const panel = document.querySelector(".lead-panel");
      if (panel) panel.style.display = "";
      scrollToSection(".lead-panel");
      const leadEl = byId("lead-email");
      if (leadEl) leadEl.focus({ preventScroll: true });
      return;
    }
    scrollToSection(".lead-panel");
    const leadEl = byId("lead-email");
    if (leadEl) leadEl.focus({ preventScroll: true });
  });
}

byId("upload-evidence").addEventListener("click", () => {
  byId("evidence-files").click();
});

byId("evidence-files").addEventListener("change", async (event) => {
  await applyEvidenceFiles(event.target.files);
});

byId("download-pdf").addEventListener("click", downloadDemoReport);

byId("enter-manual-data").addEventListener("click", () => {
  const modal = byId("manual-data-modal");
  if (typeof modal.showModal === "function" && !modal.open) modal.showModal();
  byId("manual-data-notes").focus();
});

byId("manual-data-save").addEventListener("click", applyManualDataNotes);

byId("manual-data-close").addEventListener("click", () => {
  byId("manual-data-modal").close();
});

document.querySelectorAll(".theme-card").forEach((button) => {
  button.addEventListener("click", () => {
    if (!unlocked) return;
    renderInvestorTheme(button.dataset.theme);
  });
});

// Research card theme buttons — no registration gate
const themeData = {
  privateCredit: {
    title: { en: "Private credit", zh: "私域信用" },
    copy: { en: "Short-term property-backed lending can be assessed through loan-to-value, exit strategy, borrower strength and security position.", zh: "短期房产抵押贷款的风险评估主要依据贷款价值比、退出策略、借款人资质和担保结构。" },
    points: { en: ["Indicative LVR and valuation buffer", "Security ranking and repayment source", "Documentation required before any opportunity review"], zh: ["指示性LVR和估值缓冲", "担保优先级和还款来源", "机会审核前需提交材料"] }
  },
  developmentFinance: {
    title: { en: "Development finance", zh: "开发融资" },
    copy: { en: "Staged property development funding requires assessment of feasibility, pre-sales, builder track record and exit yield.", zh: "阶段性房地产开发融资需评估可行性、预售情况、建筑商资质和退出收益率。" },
    points: { en: ["Feasibility study and financial modelling", "Pre-sales percentage and buyer quality", "Builder experience and delivery track record"], zh: ["可行性研究和财务模型", "预售比例和买家质量", "建筑商经验和交付记录"] }
  },
  incomeProperty: {
    title: { en: "Income property", zh: "收益型地产" },
    copy: { en: "Yield-focused property investment evaluated through rental income, expense ratios, tenant quality and hold period.", zh: "以租金收益为核心的房产投资，评估租金收入、费用比率、租户质量和持有周期。" },
    points: { en: ["Net rental yield and gross rent multiplier", "Tenant quality and lease terms", "Capital expenditure reserve and hold period"], zh: ["净租金收益率和总租金倍数", "租户质量和租约条款", "资本支出预留和持有周期"] }
  }
};
function renderResearchTheme(themeKey) {
  const data = themeData[themeKey];
  if (!data) return;
  const lang = language === "zh" ? "zh" : "en";
  byId("research-investor-title").textContent = data.title[lang];
  byId("research-investor-copy").textContent = data.copy[lang];
  const list = byId("research-investor-list");
  list.innerHTML = "";
  data.points[lang].forEach(p => { const li = document.createElement("li"); li.textContent = p; list.appendChild(li); });
  byId("research-investor-detail").classList.remove("hidden");
}
document.querySelectorAll(".research-link-btn").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    renderResearchTheme(btn.dataset.theme);
  });
});

document.querySelectorAll(".detail-panel, .detail-trigger").forEach((element) => {
  element.addEventListener("click", () => {
    if (unlocked) {
      // Toggle detail-panel content visibility when unlocked
      element.classList.toggle("expanded");
      const content = element.querySelector(".panel-inner");
      if (content) {
        if (element.classList.contains("expanded")) {
          content.style.maxHeight = content.scrollHeight + "px";
          content.style.opacity = "1";
        } else {
          content.style.maxHeight = "0";
          content.style.opacity = "0";
        }
      }
      return;
    }
    const detail = element.dataset.detail || "full report detail";
    byId("unlock-title").textContent =
      language === "zh" ? "注册后可查看该详细内容。" : `Register to view ${detail}.`;
    byId("unlock-modal").showModal();
  });
});

byId("modal-close").addEventListener("click", () => {
  byId("unlock-modal").close();
});

byId("modal-register").addEventListener("click", () => {
  byId("unlock-modal").close();
  byId("lead-email").focus();
  document.querySelector(".lead-panel").scrollIntoView({ behavior: "smooth", block: "start" });
});

byId("guide-comparables").addEventListener("click", () => {
  byId("report-guide-modal").close();
  scrollToSection("#comparables");
});

byId("guide-location").addEventListener("click", () => {
  byId("report-guide-modal").close();
  scrollToSection("#location");
});

byId("guide-close").addEventListener("click", () => {
  byId("report-guide-modal").close();
});

byId("pdf-fill-details").addEventListener("click", () => {
  byId("pdf-requirements-modal").close();
  scrollToSection(".lead-panel");
  byId("lead-phone").focus({ preventScroll: true });
});

byId("pdf-close").addEventListener("click", () => {
  byId("pdf-requirements-modal").close();
});

byId("open-qr-modal").addEventListener("click", () => {
  const modal = byId("qr-modal");
  if (typeof modal.showModal === "function" && !modal.open) modal.showModal();
});

byId("qr-close").addEventListener("click", () => {
  byId("qr-modal").close();
});

// 确保初始地址输入栏为空（防止浏览器 autofill/storage 污染）
document.addEventListener("DOMContentLoaded", () => {
  byId("address").value = "";
  // Self-heal stale localStorage: if payments are off and the stored lead ID
  // isn't from this session, verify it still exists on server
  var storedId = localStorage.getItem("aushomevalue.leadContactId");
  if (storedId && !paymentsEnabled) {
    fetch("/api/lead-consent?id=" + encodeURIComponent(storedId))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.ok) {
          localStorage.removeItem("aushomevalue.leadContactId");
          localStorage.removeItem("aushomevalue.leadConsented");
        }
      })
      .catch(function () {
        // Network error — keep the stored id, might be a transient issue
      });
  }
});

applyLanguage();

/* ── URL query param auto-valuation ── */
(function autoValuationFromURL() {
  var params = new URLSearchParams(window.location.search);
  var addr = params.get("address");
  if (!addr || !addr.trim()) return;
  var ptype = params.get("type") || "House";
  var targetBtn = byId("start-valuation");
  var addrInput = byId("address");
  if (addrInput) addrInput.value = addr;
  /* Auto-trigger valuation after short delay for DOM settle */
  setTimeout(function () {
    if (targetBtn) {
      targetBtn.click();
    }
  }, 100);
})();

/* Phase 1B: Full report Coming Soon — no localStorage restore allowed */
/* Remove restoreReportUnlock(); valuation report unlock not available in Phase 1B */

/* ── Home Page Top Opportunities Snippet (live from API) ── */
async function loadHomeOpportunities() {
  const el = document.getElementById('home-snippet');
  if (!el) return;
  try {
    const categories = {
      balanced: { label: 'Balanced Outlook', color: '#0d6b57' },
      growth:   { label: 'Growth Outlook',   color: '#065f46' },
      cashflow: { label: 'Income Outlook',   color: '#8a4b0f' },
      school:   { label: 'School Outlook',   color: '#1e40af' },
      value:    { label: 'Value Outlook',    color: '#475569' }
    };
    const strategyResults = await Promise.all(Object.keys(categories).map(async strategy => {
      const res = await fetch('/api/opportunity?maxResults=100&strategy=' + encodeURIComponent(strategy));
      const data = await res.json();
      const items = Array.isArray(data.opportunities) ? data.opportunities : data.items;
      const evidenceQualified = data.ok && Array.isArray(items)
        ? items.filter(item => Number(item.confidenceScore) >= 50
          && (!Array.isArray(item.missingData) || item.missingData.length <= 3))
        : [];
      const distinctScores = new Set();
      const displayItems = evidenceQualified.filter(item => {
        const value = item.score && item.score.value != null
          ? Number(item.score.value)
          : Number(item.futureOpportunityIndex);
        if (!Number.isFinite(value) || distinctScores.has(value)) return false;
        distinctScores.add(value);
        return true;
      }).slice(0, 3);
      return { strategy, items: displayItems };
    }));
    if (!strategyResults.some(result => result.items.length > 0)) return;

    const esc = value => String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    let html = `<div id="top-opportunities" style="max-width:960px;margin:40px auto;padding:0 20px;">
  <h2>Future Opportunity Outlook</h2>
  <p style="color:#66736d;margin-bottom:20px;">3-5 year 0-100 opportunity index based on demand, supply, relative value, rental pressure and evidence quality. Not a price forecast.</p>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px;">`;

    for (const result of strategyResults) {
      const cfg = categories[result.strategy];
      const items = result.items;
      if (items.length === 0) continue;
      html += `<div><h3 style="color:${cfg.color};">${cfg.label}</h3>`;
      items.forEach(o => {
        const slug = String(o.suburb || '').toLowerCase().replace(/\s+/g, '-') + '-' + (o.state||'vic').toLowerCase();
        const rawScore = o.score && o.score.value != null ? o.score.value : o.futureOpportunityIndex;
        const score = Number.isFinite(Number(rawScore)) ? Number(rawScore).toFixed(1).replace(/\.0$/, '') + '/100' : 'Data unavailable';
        const detail = `${o.band || 'Outlook'} · ${o.forecastHorizon || '3-5 years'}`;
        html += `<div><a href="/suburb/${esc(slug)}.html">${esc(o.suburb)}</a> <span aria-label="Future Opportunity Index ${esc(score)}" style="background:${cfg.color};color:white;border-radius:20px;padding:2px 8px;font-size:0.8rem;">${esc(score)}</span> <span style="color:#66736d;font-size:0.8rem;">${esc(detail)}</span></div>`;
      });
      html += `</div>`;
    }

    html += `
  </div>
  <div style="text-align:center;margin-top:24px;"><a href="/opportunities/" style="background:#0d6b57;color:white;padding:10px 24px;border-radius:8px;text-decoration:none;font-weight:600;">View Future Outlook →</a></div>
</div>`;

    el.innerHTML = html;
  } catch(e) {
    // Non-critical — fallback silently
  }
}

// Load on page ready
setTimeout(loadHomeOpportunities, 100);

/* ── Opportunity Scan (Top Opportunities page) — gate behind registration ── */
const oppSearchBtn = document.getElementById("opp-search-btn");
const oppResults = document.getElementById("opp-results");
const oppLoading = document.getElementById("opp-loading");
const oppHint = document.querySelector(".opp-hint");

/**
 * Render personalised Top 10 cards.
 * Shows: suburb, Future Opportunity Index, reason, risk, confidence, dataUpdated.
 * NO growth3y, NO High Growth, NO "Growth: x%".
 * When API data is unavailable, show "Data unavailable" — never fall back to generic rankings.
 */
function renderPersonalisedTop10(top10) {
  oppLoading.classList.add("hidden");
  oppSearchBtn.disabled = false;
  if (!top10 || !Array.isArray(top10) || top10.length === 0) {
    oppResults.innerHTML = '<div class="opp-placeholder"><p>Data unavailable. No personalised rankings available at this time.</p></div>';
    return;
  }
  var esc = function (value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };
  var html = '<p class="opp-meta">Personalised Top ' + top10.length + ' — Future Opportunity Index ranked for your preferences</p>';
  top10.forEach(function (o) {
    var suburb = o.suburb || 'Unknown';
    var baseRaw = o.baseFutureScore != null ? o.baseFutureScore : o.baseScore;
    var persRaw = o.personalisedFutureScore != null ? o.personalisedFutureScore : o.personalisedScore;
    var baseScore = baseRaw != null ? Number(baseRaw).toFixed(1) : 'N/A';
    var persScore = persRaw != null ? Number(persRaw).toFixed(1) : 'N/A';
    var reason = o.reason || 'Data unavailable';
    var risk = o.risk || 'Standard market risk profile';
    var confidence = o.confidence || 'Low';
    var updated = o.dataUpdated || '-';
    var horizon = o.forecastHorizon || '3-5 years';
    var slug = suburb.toLowerCase().replace(/\s+/g, '-') + '-' + (o.state||'vic').toLowerCase();
    if (reason === 'Data unavailable') {
      // data truly unavailable — don't pretend
      html += '\n<div class="opp-result-card opp-card-unavailable">';
      html += '<div class="opp-result-main"><div class="address">' + esc(suburb) + '</div>';
      html += '<div style="color:#999;font-size:0.85rem;margin-top:6px;">Data unavailable</div></div>';
      html += '</div>';
    } else {
      html += '\n<div class="opp-result-card">';
      html += '<div class="opp-result-main">';
      html += '<div class="address"><a href="/suburb/' + esc(slug) + '.html">' + esc(suburb) + '</a></div>';
      html += '<div class="opp-scores">';
      html += '<span>Future Index: ' + esc(baseScore) + ' → ' + esc(persScore) + '</span>';
      html += '<span>Horizon: ' + esc(horizon) + '</span>';
      html += '<span>Confidence: ' + esc(confidence) + '</span>';
      html += '<span>Updated: ' + esc(updated) + '</span>';
      html += '</div>';
      html += '<div class="opp-reason" style="margin-top:6px;font-size:0.85rem;color:#17211d;">' + esc(reason) + '</div>';
      html += '<div class="opp-risk" style="margin-top:4px;font-size:0.8rem;color:#66736d;">Risk: ' + esc(risk) + '</div>';
      html += '</div>';
      html += '<div class="opp-score-badge">' + esc(persScore) + '</div>';
      html += '</div>';
    }
  });
  oppResults.innerHTML = html;
}

async function runOpportunityScan() {
  // Phase 2: Three-tier opportunity gate
  // Tier 1: free (no cookie) → show registration gate
  // Tier 2: registered (opportunity_registered cookie) → personalised Top 10
  // Tier 3: subscribed (opportunity_subscribed cookie) → full access (Coming Soon)
  if (window.opportunityGate) {
    oppLoading.classList.remove("hidden");
    oppLoading.textContent = language === "zh" ? "正在检查访问权限……" : "Checking access…";
    if (oppHint) {
      oppHint.textContent = language === "zh"
        ? "正在打开免费个性化排名表单……"
        : "Opening the free personalised ranking form…";
    }
    oppSearchBtn.disabled = true;
    const strategy = document.getElementById("opp-strategy").value;
    const ptype = document.getElementById("opp-type").value;
    const minP = document.getElementById("opp-min-price").value;
    const maxP = document.getElementById("opp-max-price").value;
    const stateEl = document.getElementById("opp-state");
    const state = stateEl ? stateEl.value : "vic";
    const gateResult = await window.opportunityGate.run({
      language: language,
      strategy: strategy,
      propertyType: ptype || null,
      budgetMin: minP && Number(minP) > 0 ? Number(minP) : null,
      budgetMax: maxP && Number(maxP) < 99999999 ? Number(maxP) : null,
      state: state
    }, async function (d) {
      // Registration success — render personalised top10 directly
      if (d && d.top10) {
        renderPersonalisedTop10(d.top10);
      } else {
        oppResults.innerHTML = '<div class="opp-placeholder"><p>Data unavailable. Please try again later.</p></div>';
      }
    });
    oppLoading.classList.add("hidden");
    oppSearchBtn.disabled = false;
    if (gateResult && gateResult.gateShown) {
      if (oppHint) {
        oppHint.textContent = language === "zh"
          ? "表单已打开。填写邮箱和偏好后即可生成个性化 Top 10。"
          : "Form opened. Enter your email and preferences to generate a personalised Top 10.";
      }
      return;
    }
  }

  // Already authenticated — fetch personalised top 10 using the filters that are
  // currently visible in the form. Stored preferences are only a server fallback
  // when a caller does not provide active filters.
  oppLoading.classList.remove("hidden");
  oppLoading.textContent = "Personalising your rankings...";
  oppSearchBtn.disabled = true;
  oppResults.innerHTML = "";
  var coldTimer = setTimeout(function () {
    oppLoading.textContent = "Still scanning — this may take a moment on first run.";
  }, 15000);
  try {
    var activeFilters = new URLSearchParams({
      re_rank: "1",
      goal: document.getElementById("opp-strategy").value || "balanced",
      propertyType: document.getElementById("opp-type").value || "either",
      state: (document.getElementById("opp-state") || {}).value || "vic"
    });
    var activeMinPrice = document.getElementById("opp-min-price").value;
    var activeMaxPrice = document.getElementById("opp-max-price").value;
    if (activeMinPrice && Number(activeMinPrice) > 0) {
      activeFilters.set("budgetMin", activeMinPrice);
    }
    if (activeMaxPrice && Number(activeMaxPrice) < 99999999) {
      activeFilters.set("budgetMax", activeMaxPrice);
    }
    var res = await fetch("/api/unlock-opportunity?" + activeFilters.toString());
    var data = await res.json();
    clearTimeout(coldTimer);
    oppLoading.classList.add("hidden");
    oppSearchBtn.disabled = false;
    if (data.ok && data.status === "active" && data.top10 && data.top10.length > 0) {
      renderPersonalisedTop10(data.top10);
    } else {
      oppResults.innerHTML = '<div class="opp-placeholder"><p>Data unavailable. Please try again later or adjust your preferences.</p></div>';
    }
  } catch (err) {
    clearTimeout(coldTimer);
    oppLoading.classList.add("hidden");
    oppSearchBtn.disabled = false;
    oppResults.innerHTML = '<div class="opp-error">Failed to load opportunities: ' + err.message + '</div>';
  }
}

if (oppSearchBtn) {
  oppSearchBtn.addEventListener("click", runOpportunityScan);
}

document.addEventListener("hashchange", () => {
  if (window.location.hash === "#opportunities" && oppResults && oppResults.querySelector(".opp-placeholder")) {
    setTimeout(runOpportunityScan, 300);
  }
});
