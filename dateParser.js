/**
 * SmrutiDateParser — Smart date-header parser tuned for real Smruti/Labh PDFs.
 * Supports:
 *   - Start/middle/end dates on header lines:
 *       /19/05/2023
 *       /09/02/2023 MSM Ashirwad- Mumbai
 *       London Diksha Din /07/06/2023
 *       *\/12/08/2023 labh Rest Day
 *       *** Labh /30/08/2023 Kalash Pujan Vidhi , Murti Stapan Viddhi
 *       Ghanshyam Bapa Toronto /19/10/2023
 *       /29/07/2023 ***
 *       /30/07/2023 **** Mundan
 *   - Short numeric dates: 21/2, /21/02, 21-02 (uses defaultYear & marks assumedYear)
 *   - Text months: 21 feb, 21st February 2023, Feb 21, 2025, 21 ફેબ્રુઆરી
 *   - Gujarati digits: ૨૧/૦૩/૨૦૨૪
 *   - Automatically skips:
 *       * Page footers ("Page 1 of 55")
 *       * Pure punctuation/bullet noise lines ("•", ".", "-", "◌", ",,")
 *       * Inline historical dates inside sentences (e.g. "pratishtha in /04/08/1974")
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmrutiDateParser = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const GU_DIGITS = {
    '૦': '0', '૧': '1', '૨': '2', '૩': '3', '૪': '4',
    '૫': '5', '૬': '6', '૭': '7', '૮': '8', '૯': '9',
  };

  function normalizeDigits(str) {
    return str.replace(/[૦-૯]/g, (ch) => GU_DIGITS[ch] || ch);
  }

  const MONTH_MAP = {
    jan: 1, january: 1, 'જાન્યુઆરી': 1, 'જાન્યુ': 1, 'જાન': 1,
    feb: 2, february: 2, 'ફેબ્રુઆરી': 2, 'ફેબ્રુ': 2, 'ફેબ': 2,
    mar: 3, march: 3, 'માર્ચ': 3,
    apr: 4, april: 4, 'એપ્રિલ': 4,
    may: 5, 'મે': 5,
    jun: 6, june: 6, 'જૂન': 6, 'જુન': 6,
    jul: 7, july: 7, 'જુલાઈ': 7, 'જુલાઇ': 7,
    aug: 8, august: 8, 'ઑગસ્ટ': 8, 'ઓગસ્ટ': 8, 'ઑગ': 8, 'ઓગ': 8,
    sep: 9, sept: 9, september: 9, 'સપ્ટેમ્બર': 9, 'સપ્ટે': 9, 'સપ્ટે.': 9,
    oct: 10, october: 10, 'ઑક્ટોબર': 10, 'ઓક્ટોબર': 10, 'ઑક્ટો': 10, 'ઓક્ટો': 10,
    nov: 11, november: 11, 'નવેમ્બર': 11, 'નવે': 11,
    dec: 12, december: 12, 'ડિસેમ્બર': 12, 'ડિસે': 12,
  };

  const MONTH_KEYS = Object.keys(MONTH_MAP).sort((a, b) => b.length - a.length);
  const MONTH_PATTERN = MONTH_KEYS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');

  // Strip optional leading calendar/bullet emojis and Gujarati date prefixes ("📅 તારીખ:", "તા.", "Date:")
  const RE_LEADING_DECOR = /^[\s\u{1F4C5}\u{1F4C6}\u{1F5D3}\u{1F5D2}\u{1F4CC}\u{1F4CD}\u{1F539}\u{1F538}\u{2728}\u{1F64F}\u{1FA94}\uFE0F•●○▪▫▸▹#]+/u;
  const RE_GU_DATE_PREFIX = /^(?:\s*(?:તારીખ|તા\.?|દિવસ|Date)\s*[:\-–—]?\s*)+/i;
  const RE_LOCATION_LINE = /^(?:[\s\u{1F4CD}\uFE0F•\-*]*)(?:સ્થાન|સ્થળ|Location|Place)\s*[:\-–—]\s*(.+)$/iu;
  const RE_WEEKDAY_PREFIX = /^\s*(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|સોમવાર|મંગળવાર|બુધવાર|ગુરુવાર|શુક્રવાર|શનિવાર|રવિવાર|સોમ|મંગળ|બુધ|ગુરુ|શુક્ર|શનિ|રવિ)[,.\s\-–—]+/i;

  // ISO YYYY-MM-DD or YYYY/MM/DD
  const RE_YMD_ANY = /(?:^|[\s*•\-(\[])(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?=\s|$|[:\-–—.,)*\]])/;
  // Header-anchored & anywhere-on-line numeric DMY (allows spaces PDF.js inserts around slashes/dashes/dots)
  const RE_DMY_ANY = /(?:^|[\s*•\-(\[])(\/?)\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{2,4})(?=\s|$|[:\-–—.,)*\]])/;
  // Short DM only at line start (to avoid false matches like "1/2 cup" mid-sentence)
  const RE_DM_START = /^\s*[\/\-*•#]*\s*(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?=\s|$|[:\-–—.,)*])/;
  // Month name patterns (line start OR after prefix) — allows "21/Feb/2023", "8-Jul-23", "21st February 2023"
  const RE_D_MON = new RegExp(`^\\s*[\\/\\-*•#(\\[ ]*\\s*(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-.,\\/]+(${MONTH_PATTERN})(?:[\\s\\-.,\\/]+(\\d{2,4}))?(?=\\s|$|[:\\-–—.,)*\\]])`, 'i');
  const RE_MON_D = new RegExp(`^\\s*[\\/\\-*•#(\\[ ]*\\s*(${MONTH_PATTERN})[\\s\\-.,\\/]+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s\\-.,\\/]+(\\d{2,4}))?(?=\\s|$|[:\\-–—.,)*\\]])`, 'i');
  // Gujarati/English D-Month or Month-D anywhere on a short header line
  const RE_D_MON_ANY = new RegExp(`(?:^|[\\s*•\\-(\\[])(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-.,\\/]+(${MONTH_PATTERN})(?:[\\s\\-.,\\/]+(\\d{2,4}))?(?=\\s|$|[:\\-–—.,)*\\]])`, 'i');
  const RE_MON_D_ANY = new RegExp(`(?:^|[\\s*•\\-(\\[])(${MONTH_PATTERN})[\\s\\-.,\\/]+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s\\-.,\\/]+(\\d{2,4}))?(?=\\s|$|[:\\-–—.,)*\\]])`, 'i');

  // Collapse PDF letter-spaced lines like "S a t u r d a y ,  J u l y  8 ,  2 0 2 3"
  function collapseSpacedLetters(s) {
    const tokens = s.trim().split(/\s+/);
    if (tokens.length >= 6) {
      const singleCount = tokens.filter((t) => /^[A-Za-z0-9,./\-]$/.test(t)).length;
      if (singleCount / tokens.length >= 0.7) {
        return s.replace(/\b([A-Za-z0-9])\s+(?=[A-Za-z0-9]\b)/g, '$1').replace(/\s+([,.:])/g, '$1');
      }
    }
    return s;
  }

  const RE_PAGE_FOOTER = /^\s*page\s+\d+\s+of\s+\d+\s*$/i;
  const RE_NOISE_LINE = /^[\s•·∙◦○◌●\-–—_.,:;'"`~!?()[\]{}|\\/]+$/;

  function expandYear(rawYear, defaultYear) {
    if (!rawYear) return { year: defaultYear, assumed: true };
    let y = parseInt(rawYear, 10);
    if (rawYear.length === 2) {
      y = y <= 69 ? 2000 + y : 1900 + y;
    }
    return { year: y, assumed: false };
  }

  function isValidDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    if (y < 1900 || y > 2100) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function toISO(y, m, d) {
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function cleanTitleFragment(str) {
    return str
      .replace(/\*+/g, ' ')
      .replace(/^[\s:\-–—.,|\/#•]+|[\s:\-–—.,|\/#•]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function countStars(str) {
    const matches = str.match(/\*+/g);
    if (!matches) return 0;
    return Math.min(5, matches.reduce((max, s) => Math.max(max, s.length), 0));
  }

  function autoTagsFromHeading(headingText, stars) {
    const tags = new Set();
    const lower = headingText.toLowerCase();
    if (stars > 0 || lower.includes('labh') || headingText.includes('લાભ')) tags.add('#લાભ');
    if (lower.includes('darshan') || lower.includes('drasti') || headingText.includes('દર્શન') || headingText.includes('સમીપ') || headingText.includes('દ્રષ્ટિ') || headingText.includes('આરતી') || headingText.includes('પૂજા')) tags.add('#દર્શન');
    if (lower.includes('ashirwad') || lower.includes('katha') || lower.includes('sabha') || headingText.includes('આશીર્વાદ') || headingText.includes('કથા') || headingText.includes('સભા') || headingText.includes('ઉપદેશ') || headingText.includes('બોધ')) tags.add('#ઉપદેશ');
    if (lower.includes('diksha') || lower.includes('mahotsav') || lower.includes('patotsav') || lower.includes('ekadashi') || lower.includes('raksha') || headingText.includes('દીક્ષા') || headingText.includes('મહોત્સવ') || headingText.includes('પાટોત્સવ') || headingText.includes('એકાદશી') || headingText.includes('ઉત્સવ') || headingText.includes('પૂનમ')) tags.add('#ઉત્સવ');
    if (lower.includes('prasang') || headingText.includes('પ્રસંગ')) tags.add('#પ્રસંગ');
    if (stars >= 1 || headingText.includes('ખાસ') || headingText.includes('વિશેષ')) tags.add('#ખાસ');
    return [...tags];
  }

  function isNoiseLine(line) {
    const t = line.trim();
    if (!t) return true;
    if (RE_PAGE_FOOTER.test(t)) return true;
    if (RE_NOISE_LINE.test(t)) return true;
    return false;
  }

  /**
   * Detect a date header on a line (start, middle, or end).
   * Rejects obvious inline historical references like "pratishtha in /04/08/1974".
   */
  function detectDateLine(originalLine, defaultYear) {
    const trimmed = originalLine.trim();
    if (!trimmed || RE_PAGE_FOOTER.test(trimmed)) return null;

    // Skip obvious Table of Contents lines (e.g. "21 23 April 2026 ... pp. 66–67" or "April 2026 (Part 2), pp. 66–")
    if (/\bpp?\.\s*\d{1,4}\s*(?:[-–—]\s*\d{0,4})?/.test(trimmed) || /\(Part\s*\d+\)\s*,\s*pp?\./i.test(trimmed)) {
      return null;
    }

    const line = collapseSpacedLetters(normalizeDigits(trimmed))
      .replace(RE_LEADING_DECOR, '')
      .replace(RE_GU_DATE_PREFIX, '')
      .replace(RE_WEEKDAY_PREFIX, '')
      .replace(RE_GU_DATE_PREFIX, '');

    // 0. ISO YYYY-MM-DD anywhere on a short header line
    if (line.length <= 140) {
      const ym = line.match(RE_YMD_ANY);
      if (ym) {
        const y = parseInt(ym[1], 10);
        const mo = parseInt(ym[2], 10);
        const d = parseInt(ym[3], 10);
        if (isValidDate(y, mo, d)) {
          const before = line.slice(0, ym.index).trim();
          const after = line.slice(ym.index + ym[0].length).trim();
          const stars = countStars(trimmed);
          const titleText = cleanTitleFragment(`${before} ${after}`);
          return {
            iso: toISO(y, mo, d),
            raw: ym[0].replace(/^[\s*•\-(\[]+/, '').trim(),
            title: titleText,
            remainder: '',
            stars,
            autoTags: autoTagsFromHeading(`${before} ${after}`, stars),
            assumedYear: false,
            confidence: 'full',
          };
        }
      }
    }

    // 1. Full DD/MM/YY(YY) anywhere on a header line (<= 180 chars)
    if (line.length <= 180) {
      const m = line.match(RE_DMY_ANY);
      if (m) {
        const leadingSlash = m[1] === '/';
        const d = parseInt(m[2], 10);
        const mo = parseInt(m[3], 10);
        const { year, assumed } = expandYear(m[4], defaultYear);

        if (isValidDate(year, mo, d)) {
          const matchStart = m.index;
          const before = line.slice(0, matchStart).trim();
          const after = line.slice(matchStart + m[0].length).trim();

          // Ignore inline historical references like "in /04/08/1974" or "Selvas /11/06/1996"
          const precededByPrep = /\b(in|on|from|since|till|until|to)\s*$/i.test(before);
          const veryOldYear = year < 2015 && (precededByPrep || (!leadingSlash && before.length > 0));
          const looksLikeInlineHistorical =
            (precededByPrep && !/^[*•\s]*$/.test(before)) ||
            (year < 2005 && before.length > 0 && !/^\*+$/.test(before));

          if (!veryOldYear && !looksLikeInlineHistorical) {
            const stars = countStars(trimmed);
            const titleText = cleanTitleFragment(`${before} ${after}`);
            return {
              iso: toISO(year, mo, d),
              raw: m[0].replace(/^[\s*•\-(\[]+/, '').trim(),
              title: titleText,
              remainder: '',
              stars,
              autoTags: autoTagsFromHeading(`${before} ${after}`, stars),
              assumedYear: assumed,
              confidence: assumed ? 'assumed' : 'full',
            };
          }
        }
      }
    }

    // 2. DD MMM [YY(YY)] at line start
    let m = line.match(RE_D_MON);
    if (m) {
      const d = parseInt(m[1], 10);
      const mo = MONTH_MAP[m[2].toLowerCase()];
      const { year, assumed } = expandYear(m[3], defaultYear);
      if (mo && isValidDate(year, mo, d)) {
        const after = originalLine.slice(m[0].length);
        const stars = countStars(trimmed);
        const title = cleanTitleFragment(after);
        return {
          iso: toISO(year, mo, d),
          raw: m[0].trim(),
          title,
          remainder: '',
          stars,
          autoTags: autoTagsFromHeading(title, stars),
          assumedYear: assumed,
          confidence: assumed ? 'assumed' : 'full',
        };
      }
    }

    // 3. MMM DD [YY(YY)] at line start
    m = line.match(RE_MON_D);
    if (m) {
      const mo = MONTH_MAP[m[1].toLowerCase()];
      const d = parseInt(m[2], 10);
      const { year, assumed } = expandYear(m[3], defaultYear);
      if (mo && isValidDate(year, mo, d)) {
        const after = originalLine.slice(m[0].length);
        const stars = countStars(trimmed);
        const title = cleanTitleFragment(after);
        return {
          iso: toISO(year, mo, d),
          raw: m[0].trim(),
          title,
          remainder: '',
          stars,
          autoTags: autoTagsFromHeading(title, stars),
          assumedYear: assumed,
          confidence: assumed ? 'assumed' : 'full',
        };
      }
    }

    // 4. Short DD/MM at line start (e.g. "21/2", "/21/02", "તા. ૨૧/૨")
    m = line.match(RE_DM_START);
    if (m) {
      const d = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      if (isValidDate(defaultYear, mo, d)) {
        const after = line.slice(m[0].length);
        const stars = countStars(trimmed);
        const title = cleanTitleFragment(after);
        return {
          iso: toISO(defaultYear, mo, d),
          raw: m[0].trim(),
          title,
          remainder: '',
          stars,
          autoTags: autoTagsFromHeading(title, stars),
          assumedYear: true,
          confidence: 'assumed',
        };
      }
    }

    // 5. D-Month OR Month-D anywhere on a short header line (e.g. "લાભ ૨૧ ફેબ્રુઆરી ૨૦૨૩", "Shibir 21 feb", "Notes - July 8, 2023")
    if (line.length <= 120) {
      m = line.match(RE_D_MON_ANY);
      if (m) {
        const d = parseInt(m[1], 10);
        const mo = MONTH_MAP[m[2].toLowerCase()];
        const { year, assumed } = expandYear(m[3], defaultYear);
        if (mo && isValidDate(year, mo, d)) {
          const before = line.slice(0, m.index).trim();
          const after = line.slice(m.index + m[0].length).trim();
          const stars = countStars(trimmed);
          const title = cleanTitleFragment(`${before} ${after}`);
          return {
            iso: toISO(year, mo, d),
            raw: m[0].replace(/^[\s*•\-(\[]+/, '').trim(),
            title,
            remainder: '',
            stars,
            autoTags: autoTagsFromHeading(`${before} ${after}`, stars),
            assumedYear: assumed,
            confidence: assumed ? 'assumed' : 'full',
          };
        }
      }
      m = line.match(RE_MON_D_ANY);
      if (m) {
        const mo = MONTH_MAP[m[1].toLowerCase()];
        const d = parseInt(m[2], 10);
        const { year, assumed } = expandYear(m[3], defaultYear);
        if (mo && isValidDate(year, mo, d)) {
          const before = line.slice(0, m.index).trim();
          const after = line.slice(m.index + m[0].length).trim();
          const stars = countStars(trimmed);
          const title = cleanTitleFragment(`${before} ${after}`);
          return {
            iso: toISO(year, mo, d),
            raw: m[0].replace(/^[\s*•\-(\[]+/, '').trim(),
            title,
            remainder: '',
            stars,
            autoTags: autoTagsFromHeading(`${before} ${after}`, stars),
            assumedYear: assumed,
            confidence: assumed ? 'assumed' : 'full',
          };
        }
      }
    }

    return null;
  }

  /**
   * Parse raw text into structured smruti entries.
   * Strips page footers & pure-punctuation noise lines, merges duplicate empty headers.
   */
  const KNOWN_LOCATIONS = [
    ['Robbinsville', /\brobbinsville\b|રોબિન્સવિલ/i],
    ['Sarangpur', /\bsarangpur\b|સારંગપુર/i],
    ['Ahmedabad', /\b(?:ahmedabad|amdavad)\b|અમદાવાદ/i],
    ['Bochasan', /\bbochasan\b|બોચાસણ/i],
    ['Gondal', /\bgondal\b|ગોંડલ/i],
    ['Gadhada', /\bgadhada\b|ગઢડા/i],
    ['Atladara', /\batladara\b|અટલાદરા/i],
    ['Vadodara', /\b(?:vadodara|baroda)\b|વડોદરા/i],
    ['London', /\b(?:london|neasden)\b|લંડન/i],
    ['Mumbai', /\b(?:mumbai|bombay|dadar)\b|મુંબઈ|દાદર/i],
    ['Toronto', /\btoronto\b|ટોરોન્ટો/i],
    ['Chicago', /\bchicago\b|શિકાગો/i],
    ['Houston', /\bhouston\b|હ્યુસ્ટન/i],
    ['Atlanta', /\batlanta\b|એટલાન્ટા/i],
    ['Dallas', /\bdallas\b|ડલ્લાસ/i],
    ['Edison', /\bedison\b|એડિસન/i],
    ['Abu Dhabi', /\babu\s*dhabi\b|અબુ\s*ધાબી/i],
    ['Nairobi', /\bnairobi\b|નૈરોબી/i],
    ['Sydney', /\bsydney\b|સિડની/i],
    ['Sankari', /\bsankari\b|સાંકરી/i],
    ['Selvas', /\b(?:selvas|silvassa)\b|સેલવાસ/i],
    ['Valsad', /\bvalsad\b|વલસાડ/i],
    ['Surat', /\bsurat\b|સુરત/i],
    ['Rajkot', /\brajkot\b|રાજકોટ/i],
    ['Tithal', /\btithal\b|તીથલ/i],
    ['Chansad', /\bchansad\b|ચાણસદ/i],
    ['Nadiad', /\bnadiad\b|નડિયાદ/i],
    ['Vadtal', /\bvadtal\b|વડતાલ/i],
    ['Gandhinagar', /\bgandhinagar\b|ગાંધીનગર/i],
    ['Bhavnagar', /\bbhavnagar\b|ભાવનગર/i],
    ['Anand', /\banand\b|આણંદ/i],
    ['Navsari', /\bnavsari\b|નવસારી/i],
    ['Bharuch', /\bbharuch\b|ભરૂચ/i],
    ['Mahemdavad', /\bmahemdavad\b|મહેમદાવાદ/i],
    ['Jamnagar', /\bjamnagar\b|જામનગર/i],
    ['Junagadh', /\bjunagadh\b|જૂનાગઢ/i],
    ['Mehsana', /\bmehsana\b|મહેસાણા/i],
    ['Sankalp', null], // placeholder never matched
  ].filter(([, re]) => re);

  function detectLocationInText(title = '', body = '') {
    const combined = `${title || ''}\n${body || ''}`;
    const lines = combined.split('\n');
    // 1. Explicit "📍 સ્થાન: સારંગપુર" or "Location: Robbinsville" line
    for (const ln of lines) {
      const lm = ln.trim().match(RE_LOCATION_LINE);
      if (lm && lm[1]) {
        const cleaned = lm[1].replace(/[.,;]+$/, '').trim();
        if (cleaned.length >= 2 && cleaned.length <= 45) return cleaned;
      }
    }
    // 2. Known satsang/mandir/city names (check title first, then body)
    const searchOrder = [title || '', lines.slice(0, 8).join('\n'), body || ''];
    for (const chunk of searchOrder) {
      if (!chunk) continue;
      for (const [label, re] of KNOWN_LOCATIONS) {
        if (re.test(chunk)) return label;
      }
    }
    return '';
  }

  function parseText(text, defaultYear = new Date().getFullYear(), options = {}) {
    const cleanNoise = options.cleanNoise !== false;
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const entries = [];
    let current = null;

    function flush() {
      if (!current) return;
      const rawJoined = current.lines.join('\n');
      const photoTokens = [];
      const cleanBody = rawJoined
        .replace(/\[\[SMRUTI_IMG:(\d+)\]\]/g, (_, idx) => {
          photoTokens.push(Number(idx));
          return '';
        })
        .split('\n')
        .map((ln) => ln.replace(/[ \t]{2,}/g, ' ').trimEnd())
        .join('\n')
        .replace(/(?:^|\n)[ \t]*-{3,}[ \t]*(?:\n[ \t]*-{3,}[ \t]*)+/g, '\n---')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      // Auto-detect explicit location line OR known satsang/mandir/city mentioned in title/body
      const detectedLocation = current.location || detectLocationInText(current.title || '', cleanBody);

      if (cleanBody.length > 0 || photoTokens.length > 0) {
        const body = cleanBody || (photoTokens.length ? '📷 Photo memory' : '');
        const starsPrefix = current.stars > 0 ? `${'★'.repeat(current.stars)} ` : '';
        const derivedTitle = current.title
          ? `${starsPrefix}${current.title}`
          : (starsPrefix ? `${starsPrefix}${body.split('\n')[0].slice(0, 56)}` : body.split('\n')[0].slice(0, 64));
        entries.push({
          date: current.iso,
          rawHeader: current.raw,
          confidence: current.confidence,
          stars: current.stars || 0,
          autoTags: current.autoTags || [],
          location: detectedLocation,
          photoIndices: photoTokens,
          body,
          title: derivedTitle,
        });
      }
      current = null;
    }

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (RE_PAGE_FOOTER.test(trimmed)) continue;

      const hit = trimmed ? detectDateLine(rawLine, defaultYear) : null;
      if (hit) {
        // Merge duplicate consecutive headers for the same date when previous has no body yet
        if (current && current.iso === hit.iso && current.lines.length === 0) {
          current.stars = Math.max(current.stars || 0, hit.stars || 0);
          if (!current.title && hit.title) current.title = hit.title;
          else if (current.title && hit.title && current.title !== hit.title) {
            current.title = `${current.title} — ${hit.title}`;
          }
          current.autoTags = [...new Set([...(current.autoTags || []), ...(hit.autoTags || [])])];
          continue;
        }
        flush();
        current = {
          iso: hit.iso,
          raw: hit.raw,
          title: hit.title,
          stars: hit.stars,
          autoTags: hit.autoTags,
          confidence: hit.confidence,
          lines: hit.remainder ? [hit.remainder] : [],
        };
      } else {
        if (cleanNoise && isNoiseLine(rawLine)) continue;
        if (!current) {
          if (!trimmed) continue;
          current = {
            iso: '',
            raw: '',
            title: '',
            stars: 0,
            autoTags: [],
            confidence: 'none',
            lines: [trimmed],
          };
        } else {
          current.lines.push(trimmed);
        }
      }
    }
    flush();

    return entries;
  }

  return {
    detectDateLine,
    detectLocationInText,
    parseText,
    normalizeDigits,
    isNoiseLine,
  };
});
