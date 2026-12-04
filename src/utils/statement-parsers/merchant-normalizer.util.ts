export interface ClassifierCategoryRef {
  id: string;
  name: string;
  type?: string | null;
}

interface CanonicalMerchantRule {
  pattern: RegExp;
  merchant: string;
  categoryKeywords: string[];
}

const UK_PAYMENT_PREFIX_REGEX =
  /^(?:(?:VIS|\)\)\)|DD|SO|BP|CR|TFR|ATM|CHQ|DR|OBP|FPO|FPI|BGC|PAY)\s+|(?:CARD\s+PAYMENT\s+TO|DIRECT\s+DEBIT\s+(?:PAYMENT\s+)?TO|STANDING\s+ORDER\s+TO|FASTER\s+PAYMENTS?\s+(?:RECEIPT\s+FROM|TO|FROM)|PAYMENT\s+TO|PAYMENT\s+FROM|BANK\s+GIRO\s+CREDIT)\s+)+/i;

const TRAILING_NOISE_PATTERNS: RegExp[] = [
  /\bON\s+\d{1,2}\s+[A-Z]{3}(?:\s+\d{2,4})?\b.*$/i,
  /\bCARD\s+\*?\d{4}\b.*$/i,
  /\bREF(?:ERENCE)?[:\s#-]*[A-Z0-9-]{3,}\b.*$/i,
  /\bMANDATE\s+\d+\b.*$/i,
  /\b(?:LONDON|MANCHESTER|BIRMINGHAM|LEEDS|BRISTOL|EDINBURGH|GLASGOW|CARDIFF)\s+(?:GB|GBR|UK)\b$/i,
  /\s+(?:GB|GBR|UK)$/i,
  /\s+#\d{2,}$/i,
  /\s+\d{3,}$/i,
];

const CANONICAL_UK_MERCHANTS: CanonicalMerchantRule[] = [
  // Groceries & Supermarkets
  {
    pattern: /\btesco\b/i,
    merchant: 'Tesco',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\bsainsbury'?s?\b/i,
    merchant: "Sainsbury's",
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\basda\b/i,
    merchant: 'Asda',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\baldi\b/i,
    merchant: 'Aldi',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\blidl\b/i,
    merchant: 'Lidl',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\bwaitrose\b/i,
    merchant: 'Waitrose',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\b(?:m&s|marks\s*&?\s*spencer)\b/i,
    merchant: 'M&S',
    categoryKeywords: ['grocer', 'supermarket', 'shopping'],
  },
  {
    pattern: /\bmorrisons?\b/i,
    merchant: 'Morrisons',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\bco-?op\b/i,
    merchant: 'Co-op',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\bocado\b/i,
    merchant: 'Ocado',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },
  {
    pattern: /\biceland\b/i,
    merchant: 'Iceland',
    categoryKeywords: ['grocer', 'supermarket', 'food'],
  },

  // Fuel & Transport
  {
    pattern: /\bshell\b/i,
    merchant: 'Shell',
    categoryKeywords: ['fuel', 'petrol', 'transport', 'car'],
  },
  {
    pattern:
      /\b(?:bp\s+(?:connect|oil|fuel|garage|service)|british\s+petroleum)\b/i,
    merchant: 'BP Fuel',
    categoryKeywords: ['fuel', 'petrol', 'transport', 'car'],
  },
  {
    pattern: /\besso\b/i,
    merchant: 'Esso',
    categoryKeywords: ['fuel', 'petrol', 'transport', 'car'],
  },
  {
    pattern: /\btexaco\b/i,
    merchant: 'Texaco',
    categoryKeywords: ['fuel', 'petrol', 'transport', 'car'],
  },
  {
    pattern: /\b(?:tfl|transport\s+for\s+london)\b/i,
    merchant: 'TfL',
    categoryKeywords: ['transport', 'commute', 'travel'],
  },
  {
    pattern:
      /\b(?:trainline|national\s+rail|gwr|lner|avanti|southern\s+rail)\b/i,
    merchant: 'Trainline',
    categoryKeywords: ['transport', 'commute', 'travel'],
  },
  {
    pattern: /\buber\s+eats\b/i,
    merchant: 'Uber Eats',
    categoryKeywords: ['dining', 'takeaway', 'restaurant', 'food'],
  },
  {
    pattern: /\buber\b/i,
    merchant: 'Uber',
    categoryKeywords: ['transport', 'taxi', 'travel'],
  },

  // Utilities, Telecoms & Housing Bills
  {
    pattern: /\boctopus\s+energy\b/i,
    merchant: 'Octopus Energy',
    categoryKeywords: ['bill', 'utilit', 'energy', 'electric', 'gas'],
  },
  {
    pattern: /\bbritish\s+gas\b/i,
    merchant: 'British Gas',
    categoryKeywords: ['bill', 'utilit', 'energy', 'gas'],
  },
  {
    pattern:
      /\b(?:edf\s+energy|ovo\s+energy|e\.?on\s+next|scottish\s*power)\b/i,
    merchant: 'Energy Utility',
    categoryKeywords: ['bill', 'utilit', 'energy'],
  },
  {
    pattern:
      /\b(?:thames\s+water|severn\s+trent|anglian\s+water|united\s+utilities|southern\s+water)\b/i,
    merchant: 'Water Utility',
    categoryKeywords: ['bill', 'utilit', 'water'],
  },
  {
    pattern: /\bcouncil\s+tax\b/i,
    merchant: 'Council Tax',
    categoryKeywords: ['council', 'bill', 'housing', 'tax'],
  },
  {
    pattern:
      /\b(?:ee\s+limited|ee\s+mobile|vodafone|o2\s+uk|three\s+uk|giffgaff|sky\s+mobile)\b/i,
    merchant: 'Mobile Network',
    categoryKeywords: ['phone', 'mobile', 'bill', 'telecom'],
  },
  {
    pattern:
      /\b(?:virgin\s+media|bt\s+broadband|bt\s+group|hyperoptic|community\s+fibre|sky\s+broadband)\b/i,
    merchant: 'Broadband',
    categoryKeywords: ['internet', 'broadband', 'bill', 'utilit'],
  },
  {
    pattern: /\b(?:tv\s+licen[cs]ing)\b/i,
    merchant: 'TV Licensing',
    categoryKeywords: ['bill', 'subscription'],
  },

  // Dining, Coffee & Takeaway
  {
    pattern: /\bcosta(?:\s+coffee)?\b/i,
    merchant: 'Costa Coffee',
    categoryKeywords: ['dining', 'coffee', 'cafe', 'restaurant'],
  },
  {
    pattern: /\bpret\s+a\s+manger\b|\bpret\b/i,
    merchant: 'Pret',
    categoryKeywords: ['dining', 'coffee', 'cafe', 'lunch'],
  },
  {
    pattern: /\bstarbucks\b/i,
    merchant: 'Starbucks',
    categoryKeywords: ['dining', 'coffee', 'cafe'],
  },
  {
    pattern: /\bdeliveroo\b/i,
    merchant: 'Deliveroo',
    categoryKeywords: ['dining', 'takeaway', 'restaurant'],
  },
  {
    pattern: /\bjust\s*eat\b/i,
    merchant: 'Just Eat',
    categoryKeywords: ['dining', 'takeaway', 'restaurant'],
  },
  {
    pattern: /\bnando'?s\b/i,
    merchant: "Nando's",
    categoryKeywords: ['dining', 'restaurant'],
  },
  {
    pattern: /\bmcdonald'?s\b/i,
    merchant: "McDonald's",
    categoryKeywords: ['dining', 'restaurant', 'takeaway'],
  },
  {
    pattern: /\bgreggs\b/i,
    merchant: 'Greggs',
    categoryKeywords: ['dining', 'coffee', 'bakery', 'food'],
  },

  // Subscriptions & Entertainment
  {
    pattern: /\bnetflix\b/i,
    merchant: 'Netflix',
    categoryKeywords: ['subscription', 'entertainment', 'streaming'],
  },
  {
    pattern: /\bspotify\b/i,
    merchant: 'Spotify',
    categoryKeywords: ['subscription', 'entertainment', 'music'],
  },
  {
    pattern: /\bdisney\s*\+?\b/i,
    merchant: 'Disney+',
    categoryKeywords: ['subscription', 'entertainment'],
  },
  {
    pattern: /\bapple\.com\/bill\b/i,
    merchant: 'Apple',
    categoryKeywords: ['subscription', 'tech', 'shopping'],
  },
  {
    pattern:
      /\b(?:puregym|the\s+gym\s+group|david\s+lloyd|nuffield\s+health)\b/i,
    merchant: 'Gym Membership',
    categoryKeywords: ['fitness', 'gym', 'health', 'subscription'],
  },

  // Retail & Health
  {
    pattern: /\b(?:amznmktplace|amazon(?:\.co\.uk|\s+prime|\s+uk)?)\b/i,
    merchant: 'Amazon',
    categoryKeywords: ['shopping', 'retail', 'household'],
  },
  {
    pattern: /\bboots\b/i,
    merchant: 'Boots',
    categoryKeywords: ['health', 'pharmacy', 'personal', 'shopping'],
  },
  {
    pattern: /\bargos\b/i,
    merchant: 'Argos',
    categoryKeywords: ['shopping', 'home', 'household'],
  },
  {
    pattern: /\bikea\b/i,
    merchant: 'IKEA',
    categoryKeywords: ['home', 'furniture', 'household', 'shopping'],
  },
  {
    pattern: /\bprimark\b/i,
    merchant: 'Primark',
    categoryKeywords: ['clothing', 'shopping'],
  },
  {
    pattern: /\bjohn\s+lewis\b/i,
    merchant: 'John Lewis',
    categoryKeywords: ['shopping', 'home'],
  },

  // UK Credit Card Issuers (help normalize merchant before debt classification)
  {
    pattern: /\bbarclaycard\b/i,
    merchant: 'Barclaycard',
    categoryKeywords: [],
  },
  {
    pattern: /\b(?:american\s+express|amex)\b/i,
    merchant: 'American Express',
    categoryKeywords: [],
  },
  {
    pattern: /\bmbna\b/i,
    merchant: 'MBNA',
    categoryKeywords: [],
  },
  {
    pattern: /\bvirgin\s+money\b/i,
    merchant: 'Virgin Money',
    categoryKeywords: [],
  },
  {
    pattern: /\bhalifax\s+(?:credit\s+)?card\b/i,
    merchant: 'Halifax Credit Card',
    categoryKeywords: [],
  },
];

function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .map((word) => {
      if (
        word.length <= 2 &&
        /^[a-z]+$/.test(word) &&
        word !== 'to' &&
        word !== 'of'
      ) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

/**
 * Strips UK bank payment codes, store/branch numbers, card suffixes, and noise
 * to return a clean human-readable merchant name deterministically.
 */
export function normalizeUkMerchantName(rawDescription: string): string {
  const collapsed = (rawDescription || '').trim().replace(/\s+/g, ' ');
  if (!collapsed) return 'Unknown Merchant';

  let cleaned = collapsed.replace(UK_PAYMENT_PREFIX_REGEX, '').trim();
  for (const noiseRegex of TRAILING_NOISE_PATTERNS) {
    cleaned = cleaned.replace(noiseRegex, '').trim();
  }

  for (const rule of CANONICAL_UK_MERCHANTS) {
    if (rule.pattern.test(cleaned) || rule.pattern.test(collapsed)) {
      return rule.merchant;
    }
  }

  // Strip generic UK store suffixes after canonical check
  cleaned = cleaned
    .replace(
      /\b(?:STORES?|SUPERSTORE|EXPRESS|METRO|EXTRA|LTD|LIMITED|PLC)\b/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return toTitleCase(collapsed);
  }
  return toTitleCase(cleaned);
}

/**
 * Matches a normalized merchant / raw description against the caller's real
 * categories using deterministic UK keyword rules (zero hardcoded UUIDs).
 */
export function suggestCategoryForMerchant(
  normalizedMerchant: string,
  rawDescription: string,
  categories: ClassifierCategoryRef[],
  preferredType: 'expense' | 'income' = 'expense',
): { categoryId: string; confidence: number; reason: string } | null {
  if (categories.length === 0) return null;

  const eligible = categories.filter((c) => {
    if (!c.type) return true;
    return c.type.toLowerCase() === preferredType;
  });
  const pool = eligible.length > 0 ? eligible : categories;

  // 1. Canonical merchant rule keyword match
  for (const rule of CANONICAL_UK_MERCHANTS) {
    if (
      rule.categoryKeywords.length > 0 &&
      (rule.merchant.toLowerCase() === normalizedMerchant.toLowerCase() ||
        rule.pattern.test(rawDescription))
    ) {
      for (const kw of rule.categoryKeywords) {
        const matched = pool.find((c) => c.name.toLowerCase().includes(kw));
        if (matched) {
          return {
            categoryId: matched.id,
            confidence: 88,
            reason: `Matched UK merchant "${rule.merchant}" to category "${matched.name}"`,
          };
        }
      }
    }
  }

  // 2. Direct category-name token match in description
  const haystack = `${normalizedMerchant} ${rawDescription}`.toLowerCase();
  for (const cat of pool) {
    const catName = cat.name.trim().toLowerCase();
    if (catName.length >= 3 && haystack.includes(catName)) {
      return {
        categoryId: cat.id,
        confidence: 82,
        reason: `Description matched category name "${cat.name}"`,
      };
    }
  }

  // 3. Broad keyword heuristics for common UK categories
  const genericKeywordMap: Array<{ pattern: RegExp; targets: string[] }> = [
    {
      pattern: /\b(supermarket|grocer|bakery|butcher|food\s+hall|market)\b/i,
      targets: ['grocer', 'food', 'supermarket'],
    },
    {
      pattern:
        /\b(petrol|diesel|fuel|filling\s+station|service\s+station|parking|mot|garage)\b/i,
      targets: ['fuel', 'car', 'transport', 'motor'],
    },
    {
      pattern:
        /\b(cafe|coffee|restaurant|pub|bar|bistro|pizza|burger|kitchen|takeaway)\b/i,
      targets: ['dining', 'restaurant', 'food', 'eating'],
    },
    {
      pattern:
        /\b(electric|gas|water|energy|broadband|mobile|council|insurance|rent|mortgage)\b/i,
      targets: ['bill', 'utilit', 'housing', 'rent'],
    },
    {
      pattern:
        /\b(pharmacy|dentist|optician|clinic|doctor|hospital|chemist)\b/i,
      targets: ['health', 'medical'],
    },
    {
      pattern:
        /\b(flight|airline|hotel|airbnb|booking\.com|easyjet|ryanair|british\s+airways)\b/i,
      targets: ['holiday', 'travel'],
    },
    {
      pattern: /\b(salary|payroll|wages|bonus|dividend|interest|cashback)\b/i,
      targets: ['salary', 'income', 'wages'],
    },
  ];

  for (const rule of genericKeywordMap) {
    if (!rule.pattern.test(haystack)) continue;
    for (const target of rule.targets) {
      const matched = pool.find((c) => c.name.toLowerCase().includes(target));
      if (matched) {
        return {
          categoryId: matched.id,
          confidence: 78,
          reason: `Matched keyword rule to category "${matched.name}"`,
        };
      }
    }
  }

  return null;
}
