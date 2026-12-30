/**
 * SmrutiSearch — Cross-language (English <-> Gujarati <-> Hindi) + fuzzy typo-tolerant search.
 * Example: typing "seva" matches "સેવા", "darshan" matches "દર્શન", "smriti" matches "સ્મૃતિ".
 */
const SmrutiSearch = (() => {
  // Common Satsang, Smruti & daily diary transliteration pairs (ASCII key -> Gujarati/Hindi terms)
  const CROSS_LANG_MAP = [
    [['seva', 'sevaa', 'sewa'], ['સેવા', 'सेवा']],
    [['darshan', 'darshn', 'darsan', 'dars'], ['દર્શન', 'दर्शन']],
    [['drasti', 'drashti', 'dristi'], ['દ્રષ્ટિ', 'દૃષ્ટિ', 'दृष्टि']],
    [['labh', 'laabh', 'lab'], ['લાભ', 'लाभ']],
    [['ashirwad', 'ashirvad', 'aashirwad', 'aashirvad'], ['આશીર્વાદ', 'आशीर्वाद']],
    [['smruti', 'smriti', 'smrutiya'], ['સ્મૃતિ', 'स्मृति']],
    [['katha', 'kathaa'], ['કથા', 'कथा']],
    [['sabha', 'sabhaa'], ['સભા', 'सभा']],
    [['mandir', 'mander', 'temple'], ['મંદિર', 'मंदिर']],
    [['guru', 'guruhari', 'guruvarya'], ['ગુરુ', 'ગુરુહરિ', 'गुरु']],
    [['bapa', 'bapaa'], ['બાપા', 'बापा']],
    [['swami', 'swamiji'], ['સ્વામી', 'स्वामी']],
    [['maharaj', 'maharaaj'], ['મહારાજ', 'महाराज']],
    [['puja', 'pooja'], ['પૂજા', 'पूजा']],
    [['aarti', 'arti'], ['આરતી', 'आरती']],
    [['bhajan', 'kirtan', 'dhun'], ['ભજન', 'કીર્તન', 'ધૂન', 'भजन']],
    [['prasang', 'prasangh'], ['પ્રસંગ', 'प्रसंग']],
    [['utsav', 'utsav', 'mahotsav'], ['ઉત્સવ', 'મહોત્સવ', 'उत्सव']],
    [['diksha', 'deeksha'], ['દીક્ષા', 'दीक्षा']],
    [['ekadashi', 'agiyaras'], ['એકાદશી', 'અગિયારસ', 'एकादशी']],
    [['poonam', 'punam'], ['પૂનમ', 'पूनम']],
    [['satsang', 'satsangh'], ['સત્સંગ', 'सत्संग']],
    [['updesh', 'upadesh', 'bodh', 'vachan'], ['ઉપદેશ', 'બોધ', 'વચન', 'उपदेश']],
    [['shibir', 'shiber'], ['શિબિર', 'शिबिर']],
    [['prasad', 'prasadi', 'thal'], ['પ્રસાદ', 'પ્રસાદી', 'થાળ', 'प्रसाद']],
    [['abhishek', 'abhishekh'], ['અભિષેક', 'अभिषेक']],
    [['krupa', 'kripa'], ['કૃપા', 'कृपा']],
    [['samp', 'ekta'], ['સંપ', 'એકતા']],
    [['mahima', 'mahimaa'], ['મહિમા', 'महिमा']],
    [['agna', 'aagna', 'agnya'], ['આજ્ઞા', 'आज्ञा']],
    [['upasana', 'upasna'], ['ઉપાસના', 'उपासना']],
    [['shanti', 'shaanti', 'peace'], ['શાંતિ', 'शांति']],
    [['anand', 'aanand', 'joy', 'sukh'], ['આનંદ', 'સુખ', 'आनंद']],
    [['raji', 'rajipo', 'raajipo'], ['રાજી', 'રાજીપો', 'राजी']],
    [['prarthna', 'prathna', 'prayer'], ['પ્રાર્થના', 'प्रार्थना']],
    [['charan', 'charansparsh', 'pag'], ['ચરણ', 'ચરણસ્પર્શ', 'પગ']],
    [['samip', 'najik', 'near'], ['સમીપ', 'નજીક']],
    [['yatra', 'tirth'], ['યાત્રા', 'તીર્થ', 'यात्रा']],
    [['sant', 'sadhu', 'santo'], ['સંત', 'સાધુ', 'સંતો', 'संत']],
    [['dham', 'akshardham'], ['ધામ', 'અક્ષરધામ', 'धाम']],
    [['patotsav', 'pratishtha'], ['પાટોત્સવ', 'પ્રતિષ્ઠા']],
    [['nischay', 'nishtha', 'shraddha'], ['નિશ્ચય', 'નિષ્ઠા', 'શ્રદ્ધા']],
    [['vichar', 'chintan'], ['વિચાર', 'ચિંતન']],
    [['khas', 'vishesh', 'special'], ['ખાસ', 'વિશેષ', 'विशेष']],
    [['dhyan', 'mala', 'tilak'], ['ધ્યાન', 'માળા', 'તિલક']],
    [['vandan', 'dandvat', 'pranam'], ['વંદન', 'દંડવત', 'પ્રણામ']],
    [['sarangpur', 'salangpur'], ['સારંગપુર', 'સાળંગપુર']],
    [['ahmedabad', 'amdavad'], ['અમદાવાદ', 'अहमदाबाद']],
    [['mumbai', 'bombay'], ['મુંબઈ', 'मुंबई']],
    [['robbinsville', 'rbv'], ['રોબિન્સવિલ']],
    [['london', 'uk'], ['લંડન']],
    [['toronto', 'canada'], ['ટોરોન્ટો']],
    [['date', 'tarikh'], ['તારીખ']],
    [['folder'], ['ફોલ્ડર']],
    [['photo', 'photos', 'pic'], ['ફોટો', 'ફોટા']],
    [['note', 'notes'], ['નોંધ', 'નોટ']],
    [['day', 'divas'], ['દિવસ']],
    [['night', 'raat'], ['રાત']],
    [['morning', 'savar', 'savare'], ['સવાર', 'સવારે']],
    [['evening', 'sanj', 'sanje'], ['સાંજ', 'સાંજે']],
    [['afternoon', 'bapor', 'bapore'], ['બપોર', 'બપોરે']],
  ];

  // Reverse index for instant lookup
  function expandQueryTerms(rawQuery) {
    const base = String(rawQuery || '').toLowerCase().trim();
    if (!base) return [];
    const tokens = base.split(/\s+/).filter(Boolean);
    const expanded = new Set([base, ...tokens]);

    for (const [engList, indicList] of CROSS_LANG_MAP) {
      const all = [...engList, ...indicList];
      for (const tok of tokens) {
        const hit = all.some((w) => {
          const wl = w.toLowerCase();
          return wl === tok || (tok.length >= 3 && (wl.startsWith(tok) || tok.startsWith(wl)));
        });
        if (hit) {
          all.forEach((w) => expanded.add(w.toLowerCase()));
        }
      }
    }
    return [...expanded];
  }

  // Lightweight bounded Levenshtein distance for typo tolerance (e.g. "darshn" ~ "darshan")
  function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function matches(haystackRaw, queryRaw) {
    const q = String(queryRaw || '').trim();
    if (!q) return true;

    const normHay = (typeof SmrutiDateParser !== 'undefined' && SmrutiDateParser.normalizeDigits)
      ? SmrutiDateParser.normalizeDigits(String(haystackRaw || '').toLowerCase())
      : String(haystackRaw || '').toLowerCase();

    const normQ = (typeof SmrutiDateParser !== 'undefined' && SmrutiDateParser.normalizeDigits)
      ? SmrutiDateParser.normalizeDigits(q.toLowerCase())
      : q.toLowerCase();

    // 1. Direct substring match
    if (normHay.includes(normQ)) return true;

    // 2. Cross-language transliteration expansion (e.g. "seva" -> "સેવા")
    const expandedTerms = expandQueryTerms(normQ);
    if (expandedTerms.some((term) => normHay.includes(term))) return true;

    // 3. Fuzzy typo-tolerant word match (for terms >= 4 chars)
    if (normQ.length >= 4 && !normQ.includes(' ')) {
      const words = normHay.split(/[\s.,;:!?()[\]{}"'\/\-–—]+/).filter((w) => w.length >= 3);
      const maxDist = normQ.length >= 6 ? 2 : 1;
      for (const w of words) {
        if (editDistance(normQ, w) <= maxDist) return true;
      }
    }

    return false;
  }

  return {
    matches,
    expandQueryTerms,
  };
})();
