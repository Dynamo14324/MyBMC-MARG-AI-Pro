export interface BmcWardMeta {
  code: string;
  geoCode: string;
  label: string;
  zone: 'Zone I (City)' | 'Zone II (City)' | 'Zone III (W. Suburbs)' | 'Zone IV (W. Suburbs)' | 'Zone V (E. Suburbs)' | 'Zone VI (E. Suburbs)' | 'Zone VII (W. Suburbs)';
  region: 'City' | 'Western Suburbs' | 'Eastern Suburbs';
  acEmail: string;
  roadEngWhatsApp: string;
  xHandle: string;
  areas: string;
  officeAddress: string;
  lat: number;
  lon: number;
}

export const BMC_WARDS: BmcWardMeta[] = [
  {
    code: 'A',
    geoCode: 'A',
    label: 'Ward A (Colaba / Fort)',
    zone: 'Zone I (City)',
    region: 'City',
    acEmail: 'ac.a@mcgm.gov.in',
    roadEngWhatsApp: '918879657698',
    xHandle: '@mybmcWardA',
    areas: 'Colaba, Cuffe Parade, Fort, Nariman Point, Marine Drive',
    officeAddress: '134 E, Shahid Bhagat Singh Marg, Fort, Mumbai 400001',
    lat: 18.922,
    lon: 72.833
  },
  {
    code: 'B',
    geoCode: 'B',
    label: 'Ward B (Dongri / Masjid)',
    zone: 'Zone I (City)',
    region: 'City',
    acEmail: 'ac.b@mcgm.gov.in',
    roadEngWhatsApp: '918879657724',
    xHandle: '@mybmcWardB',
    areas: 'Dongri, Masjid Bunder, Mohammed Ali Road, Mandvi',
    officeAddress: '121, Ramchandra Bhatt Marg, Babula Tank Cross Lane, Mumbai 400009',
    lat: 18.954,
    lon: 72.838
  },
  {
    code: 'C',
    geoCode: 'C',
    label: 'Ward C (Marine Lines / Kalbadevi)',
    zone: 'Zone I (City)',
    region: 'City',
    acEmail: 'ac.c@mcgm.gov.in',
    roadEngWhatsApp: '918879657704',
    xHandle: '@mybmcWardC',
    areas: 'Kalbadevi, Bhuleshwar, Chira Bazar, Marine Lines',
    officeAddress: '76, Shrikant Palekar Marg, Chandanwadi, Mumbai 400002',
    lat: 18.948,
    lon: 72.827
  },
  {
    code: 'D',
    geoCode: 'D',
    label: 'Ward D (Malabar Hill / Grant Rd)',
    zone: 'Zone I (City)',
    region: 'City',
    acEmail: 'ac.d@mcgm.gov.in',
    roadEngWhatsApp: '918879657694',
    xHandle: '@mybmcWardD',
    areas: 'Malabar Hill, Tardeo, Girgaon, Breach Candy, Grant Road',
    officeAddress: 'Jobanputra Compound, Nana Chowk, Mumbai 400007',
    lat: 18.961,
    lon: 72.808
  },
  {
    code: 'E',
    geoCode: 'E',
    label: 'Ward E (Byculla / Mazgaon)',
    zone: 'Zone I (City)',
    region: 'City',
    acEmail: 'ac.e@mcgm.gov.in',
    roadEngWhatsApp: '918879657712',
    xHandle: '@mybmcWardE',
    areas: 'Byculla, Mazgaon, Mumbai Central, Agripada, Nagpada',
    officeAddress: '10, Shaikh Hafijuddin Marg, Byculla (W), Mumbai 400008',
    lat: 18.976,
    lon: 72.835
  },
  {
    code: 'FN',
    geoCode: 'F/N',
    label: 'Ward F/North (Matunga / Sion)',
    zone: 'Zone II (City)',
    region: 'City',
    acEmail: 'ac.fn@mcgm.gov.in',
    roadEngWhatsApp: '918879657717',
    xHandle: '@mybmcWardFN',
    areas: 'Matunga, Sion, Wadala, Antop Hill, King Circle',
    officeAddress: 'Plot No. 96, Bhau Daji Marg, King Circle, Matunga (E), Mumbai 400019',
    lat: 19.035,
    lon: 72.861
  },
  {
    code: 'FS',
    geoCode: 'F/S',
    label: 'Ward F/South (Parel / Sewri)',
    zone: 'Zone II (City)',
    region: 'City',
    acEmail: 'ac.fs@mcgm.gov.in',
    roadEngWhatsApp: '918879657678',
    xHandle: '@mybmcWardFS',
    areas: 'Parel, Lalbaug, Sewri, Cotton Green, Wadala Road',
    officeAddress: 'Dr. B. Ambedkar Road, Parel, Mumbai 400012',
    lat: 19.002,
    lon: 72.845
  },
  {
    code: 'GN',
    geoCode: 'G/N',
    label: 'Ward G/North (Dadar / Dharavi)',
    zone: 'Zone II (City)',
    region: 'City',
    acEmail: 'ac.gn@mcgm.gov.in',
    roadEngWhatsApp: '918879657683',
    xHandle: '@mybmcWardGN',
    areas: 'Dadar West, Shivaji Park, Mahim, Dharavi, Matunga West',
    officeAddress: 'Harishchandra Yelve Marg, Dadar (W), Mumbai 400028',
    lat: 19.033,
    lon: 72.844
  },
  {
    code: 'GS',
    geoCode: 'G/S',
    label: 'Ward G/South (Worli / Lower Parel)',
    zone: 'Zone II (City)',
    region: 'City',
    acEmail: 'ac.gs@mcgm.gov.in',
    roadEngWhatsApp: '918879657693',
    xHandle: '@mybmcWardGS',
    areas: 'Worli, Prabhadevi, Lower Parel, Elphinstone, Currey Road',
    officeAddress: 'Dhanmill Naka, N. M. Joshi Marg, Lower Parel, Mumbai 400013',
    lat: 19.009,
    lon: 72.825
  },
  {
    code: 'HE',
    geoCode: 'H/E',
    label: 'Ward H/East (Bandra E / Santacruz E)',
    zone: 'Zone III (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.he@mcgm.gov.in',
    roadEngWhatsApp: '918879657671',
    xHandle: '@mybmcWardHE',
    areas: 'Bandra East, BKC, Kalina, Vakola, Santacruz East',
    officeAddress: 'Plot No. 137, T.P.S.-5, Road No. 2, Santacruz (E), Mumbai 400055',
    lat: 19.069,
    lon: 72.856
  },
  {
    code: 'HW',
    geoCode: 'H/W',
    label: 'Ward H/West (Bandra W / Khar W)',
    zone: 'Zone III (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.hw@mcgm.gov.in',
    roadEngWhatsApp: '918879657633',
    xHandle: '@mybmcWardHW',
    areas: 'Bandra West, Khar West, Santacruz West, Pali Hill',
    officeAddress: 'Saint Martin Road, Behind Bandra Police Station, Bandra (W), Mumbai 400050',
    lat: 19.064,
    lon: 72.833
  },
  {
    code: 'KE',
    geoCode: 'K/E',
    label: 'Ward K/East (Andheri E / Vile Parle E)',
    zone: 'Zone III (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.ke@mcgm.gov.in',
    roadEngWhatsApp: '918879657651',
    xHandle: '@mybmcWardKE',
    areas: 'Andheri East, Vile Parle East, Jogeshwari East, MIDC, Marol, Chakala',
    officeAddress: 'Azad Road, Gundavali, Andheri (E), Mumbai 400069',
    lat: 19.118,
    lon: 72.868
  },
  {
    code: 'KW',
    geoCode: 'K/W',
    label: 'Ward K/West (Andheri W / Juhu)',
    zone: 'Zone IV (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.kw@mcgm.gov.in',
    roadEngWhatsApp: '918879657649',
    xHandle: '@mybmcWardKW',
    areas: 'Andheri West, Juhu, Versova, Lokhandwala, Oshiwara, Vile Parle West',
    officeAddress: 'Paliram Road, Opp. Andheri Station (W), Mumbai 400058',
    lat: 19.124,
    lon: 72.833
  },
  {
    code: 'L',
    geoCode: 'L',
    label: 'Ward L (Kurla / Saki Naka)',
    zone: 'Zone V (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.l@mcgm.gov.in',
    roadEngWhatsApp: '918879657622',
    xHandle: '@mybmcWardL',
    areas: 'Kurla, Saki Naka, Chandivali, Chunabhatti, Tilak Nagar',
    officeAddress: 'Yadav Market Building, S.G. Barve Marg, Kurla (W), Mumbai 400070',
    lat: 19.076,
    lon: 72.885
  },
  {
    code: 'ME',
    geoCode: 'M/E',
    label: 'Ward M/East (Govandi / Mankhurd)',
    zone: 'Zone V (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.me@mcgm.gov.in',
    roadEngWhatsApp: '918879657612',
    xHandle: '@mybmcWardME',
    areas: 'Govandi, Mankhurd, Deonar, Trombay, Anushakti Nagar',
    officeAddress: 'M.T. Kadam Marg, Govandi (E), Mumbai 400043',
    lat: 19.055,
    lon: 72.922
  },
  {
    code: 'MW',
    geoCode: 'M/W',
    label: 'Ward M/West (Chembur)',
    zone: 'Zone V (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.mw@mcgm.gov.in',
    roadEngWhatsApp: '918879657608',
    xHandle: '@mybmcWardMW',
    areas: 'Chembur, Tilak Nagar, Mahul, Shell Colony, Sindhi Society',
    officeAddress: 'Sharadbhau Acharya Marg, Near Natraj Cinema, Chembur, Mumbai 400071',
    lat: 19.057,
    lon: 72.897
  },
  {
    code: 'N',
    geoCode: 'N',
    label: 'Ward N (Ghatkopar / Vikhroli W)',
    zone: 'Zone VI (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.n@mcgm.gov.in',
    roadEngWhatsApp: '918879657617',
    xHandle: '@mybmcWardN',
    areas: 'Ghatkopar East & West, Pant Nagar, Vidyavihar, Vikhroli West',
    officeAddress: 'Jawahar Road, Ghatkopar (E), Mumbai 400077',
    lat: 19.086,
    lon: 72.908
  },
  {
    code: 'PN',
    geoCode: 'P/N',
    label: 'Ward P/North (Malad)',
    zone: 'Zone IV (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.pn@mcgm.gov.in',
    roadEngWhatsApp: '918879657654',
    xHandle: '@mybmcWardPN',
    areas: 'Malad East & West, Kurar, Marve, Madh, Mindspace',
    officeAddress: 'Liberty Garden, Mamledarwadi Marg, Malad (W), Mumbai 400064',
    lat: 19.187,
    lon: 72.842
  },
  {
    code: 'PS',
    geoCode: 'P/S',
    label: 'Ward P/South (Goregaon)',
    zone: 'Zone IV (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.ps@mcgm.gov.in',
    roadEngWhatsApp: '918879657661',
    xHandle: '@mybmcWardPS',
    areas: 'Goregaon East & West, Aarey, Bangur Nagar, Gokuldham',
    officeAddress: 'CTS No. 746, S.V. Road, Goregaon (W), Mumbai 400104',
    lat: 19.163,
    lon: 72.851
  },
  {
    code: 'RC',
    geoCode: 'R/C',
    label: 'Ward R/Central (Borivali)',
    zone: 'Zone VII (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.rc@mcgm.gov.in',
    roadEngWhatsApp: '918879657634',
    xHandle: '@mybmcWardRC',
    areas: 'Borivali East & West, IC Colony, Gorai, Shimpoli, Magathane',
    officeAddress: 'Chandavarkar Road, Borivali (W), Mumbai 400092',
    lat: 19.230,
    lon: 72.854
  },
  {
    code: 'RN',
    geoCode: 'R/N',
    label: 'Ward R/North (Dahisar)',
    zone: 'Zone VII (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.rn@mcgm.gov.in',
    roadEngWhatsApp: '918879657636',
    xHandle: '@mybmcWardRN',
    areas: 'Dahisar East & West, Anand Nagar, Rawalpada',
    officeAddress: 'Below Sudhir Phadke Flyover, Dahisar (E), Mumbai 400068',
    lat: 19.254,
    lon: 72.860
  },
  {
    code: 'RS',
    geoCode: 'R/S',
    label: 'Ward R/South (Kandivali)',
    zone: 'Zone VII (W. Suburbs)',
    region: 'Western Suburbs',
    acEmail: 'ac.rs@mcgm.gov.in',
    roadEngWhatsApp: '918879657656',
    xHandle: '@mybmcWardRS',
    areas: 'Kandivali East & West, Thakur Village, Charkop, Mahavir Nagar',
    officeAddress: 'Mahatma Gandhi Cross Road No. 2, Kandivali (W), Mumbai 400067',
    lat: 19.205,
    lon: 72.847
  },
  {
    code: 'S',
    geoCode: 'S',
    label: 'Ward S (Bhandup / Powai)',
    zone: 'Zone VI (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.s@mcgm.gov.in',
    roadEngWhatsApp: '918879657603',
    xHandle: '@mybmcWardS',
    areas: 'Bhandup, Powai, Kanjurmarg, Vikhroli East, Nahur',
    officeAddress: 'Lal Bahadur Shastri Marg, Near Mangatram Petrol Pump, Bhandup (W), Mumbai 400078',
    lat: 19.141,
    lon: 72.928
  },
  {
    code: 'T',
    geoCode: 'T',
    label: 'Ward T (Mulund)',
    zone: 'Zone VI (E. Suburbs)',
    region: 'Eastern Suburbs',
    acEmail: 'ac.t@mcgm.gov.in',
    roadEngWhatsApp: '918879657609',
    xHandle: '@mybmcWardT',
    areas: 'Mulund East & West, Nahur West, Paanch Rasta',
    officeAddress: 'Lala Devidayal Marg, Near Paanch Rasta, Mulund (W), Mumbai 400080',
    lat: 19.172,
    lon: 72.952
  }
];

export function getWardByCode(code: string): BmcWardMeta {
  const norm = code.replace('/', '').toUpperCase();
  return BMC_WARDS.find((w) => w.code === norm || w.geoCode === code) ?? BMC_WARDS.find((w) => w.code === 'KE')!;
}
