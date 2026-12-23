import type { AgencyType } from '../types';

export interface RoadCorridor {
  id: string;
  name: string;
  agency: AgencyType;
  agencyName: string;
  email?: string;
  portalUrl: string;
  helpline?: string;
  bufferMeters: number;
  note: string;
  points: [number, number][]; // [lat, lon] polyline approximation
}

/**
 * Major non-BMC or specialized corridors across Mumbai Metropolitan Region.
 * Prevents complaints on MMRDA/MSRDC/NHAI highways/sea-links from bouncing at BMC wards.
 */
export const MUMBAI_SPECIAL_CORRIDORS: RoadCorridor[] = [
  {
    id: 'weh-mmrda',
    name: 'Western Express Highway (WEH)',
    agency: 'MMRDA',
    agencyName: 'MMRDA (transferred from PWD)',
    email: 'complaints@mailmmrda.maharashtra.gov.in',
    portalUrl: 'https://mmrda.maharashtra.gov.in/grievance-redressal',
    helpline: '022-26594000',
    bufferMeters: 55,
    note: 'WEH main carriageway & flyovers are maintained by MMRDA; service roads & adjoining drains fall under BMC Ward.',
    points: [
      [19.0545, 72.8458],
      [19.0762, 72.8515],
      [19.0972, 72.8539],
      [19.1188, 72.8548],
      [19.1415, 72.8569],
      [19.1667, 72.8555],
      [19.1885, 72.8543],
      [19.2089, 72.8608],
      [19.2291, 72.8655],
      [19.2545, 72.8698]
    ]
  },
  {
    id: 'eeh-mmrda',
    name: 'Eastern Express Highway (EEH)',
    agency: 'MMRDA',
    agencyName: 'MMRDA (transferred from PWD)',
    email: 'complaints@mailmmrda.maharashtra.gov.in',
    portalUrl: 'https://mmrda.maharashtra.gov.in/grievance-redressal',
    helpline: '022-26594000',
    bufferMeters: 55,
    note: 'EEH main express carriageway is maintained by MMRDA; adjoining ward roads & junctions belong to BMC.',
    points: [
      [19.0431, 72.8648],
      [19.0568, 72.8805],
      [19.0748, 72.8998],
      [19.0955, 72.9154],
      [19.1172, 72.9278],
      [19.1445, 72.9412],
      [19.1678, 72.9612],
      [19.1935, 72.9698]
    ]
  },
  {
    id: 'bwsl-msrdc',
    name: 'Bandra–Worli Sea Link (BWSL)',
    agency: 'MSRDC',
    agencyName: 'MSRDC (Maharashtra State Road Development Corp)',
    email: 'feedback@msrdc.org',
    portalUrl: 'https://msrdc.in',
    helpline: '1800-22-9111',
    bufferMeters: 120,
    note: 'Bandra-Worli Sea Link is under MSRDC jurisdiction.',
    points: [
      [19.0138, 72.8152],
      [19.0272, 72.8165],
      [19.0418, 72.8195],
      [19.0496, 72.8258]
    ]
  },
  {
    id: 'atal-setu-mmrda',
    name: 'Atal Setu (Mumbai Trans Harbour Link - MTHL)',
    agency: 'MMRDA',
    agencyName: 'MMRDA (Atal Setu Control)',
    email: 'complaints@mailmmrda.maharashtra.gov.in',
    portalUrl: 'https://mmrda.maharashtra.gov.in',
    helpline: '022-26594000',
    bufferMeters: 140,
    note: 'Atal Setu (MTHL) is operated by MMRDA.',
    points: [
      [19.0002, 72.8588],
      [18.9855, 72.8955],
      [18.9698, 72.9522],
      [18.9521, 73.0124]
    ]
  },
  {
    id: 'coastal-road-bmc',
    name: 'Mumbai Coastal Road (Dharmaveer Swarajya Rakshak Chhatrapati Sambhaji Maharaj Marg)',
    agency: 'BMC_COASTAL',
    agencyName: 'BMC Coastal Road Project Cell',
    email: 'dmc.infra@mcgm.gov.in',
    portalUrl: 'https://marg.mcgm.gov.in',
    helpline: '1916',
    bufferMeters: 80,
    note: 'Routed to BMC Coastal Road / DMC Infrastructure Cell alongside local Ward.',
    points: [
      [18.9432, 72.8219],
      [18.9545, 72.8091],
      [18.9722, 72.8042],
      [18.9895, 72.8112],
      [19.0091, 72.8142]
    ]
  }
];
