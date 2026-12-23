export interface MargCategory {
  id: string;
  margLabel: string;
  margMarathi: string;
  department: string;
  slaHours: number;
  legalBasis: string;
  keywords: string[];
  guardrailHint?: string;
  emergencyPhone?: string;
}

export const MARG_CATEGORIES: MargCategory[] = [
  {
    id: 'RD_POTHOLE',
    margLabel: 'Roads — Pothole / Bad Road Surface',
    margMarathi: 'रस्ते — खड्डे / खराब रस्ता पृष्ठभाग',
    department: 'Roads & Traffic',
    slaHours: 48,
    legalBasis: 'Bombay HC Order (13 Oct 2025): 48-hour mandatory pothole repair & personal officer accountability',
    keywords: ['pothole', 'crater', 'd40', 'asphalt', 'tarmac', 'road damage', 'depression', 'waterlogged hole', 'khadda'],
    guardrailHint: 'A single 2D frame captures surface area/spread; depth and sub-base compaction require field inspection.'
  },
  {
    id: 'RD_ALLIGATOR_CRACK',
    margLabel: 'Roads — Severe Cracking / Surface Breakup',
    margMarathi: 'रस्ते — रस्त्यावरील भेगा / पृष्ठभाग तुटणे',
    department: 'Roads & Traffic',
    slaHours: 72,
    legalBasis: 'BMC Citizen Charter & Bombay HC Road Maintenance Mandamus',
    keywords: ['crack', 'alligator', 'longitudinal', 'transverse', 'd00', 'd10', 'd20', 'breakup', 'ruts'],
    guardrailHint: 'Early-stage alligator cracking (D20) precedes monsoon cratering; specify resurfacing inspection.'
  },
  {
    id: 'RD_PATCH_DEFECT',
    margLabel: 'Roads — Incomplete / Shoddy Patching',
    margMarathi: 'रस्ते — निकृष्ट / अपूर्ण खड्डे दुरुस्ती',
    department: 'Roads & Traffic',
    slaHours: 48,
    legalBasis: 'Bombay HC Order (13 Oct 2025) & Aug 2026 Fake-Closure Scrutiny',
    keywords: ['patch', 'incomplete', 'uneven', 'gravel', 'cold mix', 'sunken patch', 're-opened', 'shoddy']
  },
  {
    id: 'SWD_MANHOLE',
    margLabel: 'Drainage — Open Manhole / Missing Cover / Choked Drain',
    margMarathi: 'पर्जन्य जलवाहिन्या — उघडे मॅनहोल / तुंबलेले गटार',
    department: 'Storm Water Drains (SWD)',
    slaHours: 24,
    legalBasis: 'Bombay HC High-Risk Life Hazard (24h Emergency + ₹6L/₹2.5L Compensation Mandate)',
    keywords: ['manhole', 'open manhole', 'cover missing', 'grating', 'drain', 'nalla', 'storm water', 'flooding', 'waterlogging'],
    emergencyPhone: '9324500600',
    guardrailHint: 'Open manholes carry immediate fatality risk — simultaneously alert BMC Sewerage/SWD helpline 9324500600.'
  },
  {
    id: 'RD_FOOTPATH',
    margLabel: 'Footpath — Broken Paver Blocks / Cave-in',
    margMarathi: 'पदपथ — तुटलेले पेव्हर ब्लॉक / खचलेला पदपथ',
    department: 'Maintenance (Ward Civil)',
    slaHours: 120,
    legalBasis: 'Bombay HC Pedestrian Safety Mandate',
    keywords: ['footpath', 'paver', 'sidewalk', 'broken slab', 'pedestrian', 'curb', 'cave-in']
  },
  {
    id: 'SWM_GARBAGE',
    margLabel: 'Garbage — Uncollected Waste / Open Dump',
    margMarathi: 'घनकचरा व्यवस्थापन — उघड्यावरील कचरा ढीग',
    department: 'Solid Waste Management (SWM)',
    slaHours: 24,
    legalBasis: 'BMC 24-Hour SWM Charter & Bombay HC Aug 2026 Monitoring',
    keywords: ['garbage', 'trash', 'waste', 'dump', 'bin', 'overflow', 'litter', 'plastic', 'rubbish', 'kachra']
  },
  {
    id: 'SWM_TREE_BASIN',
    margLabel: 'Garbage — Litter Inside Tree Basin',
    margMarathi: 'घनकचरा व्यवस्थापन — झाडांच्या आळ्यातील कचरा',
    department: 'Solid Waste Management (SWM)',
    slaHours: 24,
    legalBasis: 'BMC SWM 24-Hour Street Sweeping Mandate',
    keywords: ['tree basin', 'tree pit', 'litter in tree', 'garbage around tree', 'plastic in pit'],
    guardrailHint: 'Explicitly routed to SWM (not Gardens) so Ward SWM cannot close it as a Gardens issue.'
  },
  {
    id: 'SWM_DEBRIS',
    margLabel: 'Garbage — Unclaimed Debris / Rubble (Malba)',
    margMarathi: 'घनकचरा व्यवस्थापन — बेवारस राडारोडा / मलबा',
    department: 'Solid Waste Management (SWM)',
    slaHours: 72,
    legalBasis: 'BMC Construction & Demolition Waste (MDCTS) Rules',
    keywords: ['debris', 'rubble', 'malba', 'construction waste', 'sand', 'bricks', 'c&d']
  },
  {
    id: 'HE_LEAKAGE',
    margLabel: 'Water Supply — Pipe Leakage / Burst',
    margMarathi: 'जल अभियंता — पाण्याची गळती / फुटलेली जलवाहिनी',
    department: 'Hydraulic Engineering (Water Supply)',
    slaHours: 24,
    legalBasis: 'BMC 24-Hour Emergency Water Supply Charter',
    keywords: ['water leak', 'pipe burst', 'clean water', 'gushing', 'valve leak', 'water wastage']
  },
  {
    id: 'HE_CONTAMINATION',
    margLabel: 'Water Supply — Contaminated / Muddy Water',
    margMarathi: 'जल अभियंता — दूषित / गढूळ पाणीपुरवठा',
    department: 'Hydraulic Engineering (Water Supply)',
    slaHours: 24,
    legalBasis: 'BMC 24-Hour Public Health Water Mandate',
    keywords: ['dirty water', 'muddy water', 'foul smell', 'sewage mix', 'contaminated']
  },
  {
    id: 'SEW_OVERFLOW',
    margLabel: 'Sewerage — Gutter / Sewer Overflow',
    margMarathi: 'मलनिस्सारण — गटार / सांडपाणी ओव्हरफ्लो',
    department: 'Sewerage Operations',
    slaHours: 24,
    legalBasis: 'BMC Sewerage Emergency SLA (Helpline 9324500600)',
    keywords: ['sewage', 'sewer', 'overflow', 'gutter', 'foul water', 'manhole overflow'],
    emergencyPhone: '9324500600'
  },
  {
    id: 'ENC_HAWKING',
    margLabel: 'Encroachment — Illegal Hawking / Blocked Footpath',
    margMarathi: 'अतिक्रमण — अनधिकृत फेरीवाले / अडवलेला पदपथ',
    department: 'Licence / Encroachment Removal',
    slaHours: 72,
    legalBasis: 'Bombay HC Hawking Enforcement Order (June 2026 MyBMC Assist Channel)',
    keywords: ['hawker', 'stall', 'encroachment', 'blocked footpath', 'illegal shop', 'bamboo', 'tarpaulin']
  },
  {
    id: 'GARDEN_TREE',
    margLabel: 'Trees & Gardens — Fallen Branch / Dangerous Tree',
    margMarathi: 'उद्यान विभाग — पडलेली फांदी / धोकादायक झाड',
    department: 'Gardens & Tree Authority',
    slaHours: 48,
    legalBasis: 'Maharashtra Urban Areas Protection & Preservation of Trees Act',
    keywords: ['fallen tree', 'leaning tree', 'branch', 'pruning', 'trimming', 'dead tree', 'roots']
  },
  {
    id: 'SL_LIGHT',
    margLabel: 'Streetlight — Pole Dark / Exposed Live Wire',
    margMarathi: 'यांत्रिकी व विद्युत — बंद पथदिवे / उघड्या तारा',
    department: 'Mechanical & Electrical',
    slaHours: 48,
    legalBasis: 'BMC Public Lighting & Electrical Safety Charter',
    keywords: ['streetlight', 'lamp', 'dark street', 'pole', 'wire', 'junction box', 'sparking']
  },
  {
    id: 'PEST_MOSQUITO',
    margLabel: 'Pest Control — Stagnant Water / Mosquito Breeding',
    margMarathi: 'कीटकनाशक विभाग — साचलेले पाणी / डास उत्पत्ती',
    department: 'Insecticide / Pest Control',
    slaHours: 48,
    legalBasis: 'BMC Monsoon Vector-Control Protocol',
    keywords: ['mosquito', 'stagnant water', 'larvae', 'fogging', 'breeding', 'dengue', 'malaria']
  }
];

export function getMargCategory(id: string): MargCategory {
  return MARG_CATEGORIES.find((c) => c.id === id) ?? MARG_CATEGORIES[0];
}
