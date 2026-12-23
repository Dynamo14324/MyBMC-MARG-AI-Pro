import tendersRaw from '../data/mmrRoadTenders.json';
import { getWardByCode } from '../data/bmcWardsMeta';
import type { CivicTenderMatch } from '../types';

interface RawTender {
  id: string;
  ref: string;
  org: string;
  title: string;
  closingAt?: string;
  url: string;
}

const tenders = tendersRaw as RawTender[];

export function matchProbableRoadTenders(
  wardCode: string,
  landmark: string,
  categoryId: string
): CivicTenderMatch[] {
  // Road / footpath / drain works only
  if (!categoryId.startsWith('RD_') && categoryId !== 'SWD_MANHOLE') {
    return [];
  }

  const ward = getWardByCode(wardCode);
  const wardTokens = [
    ward.geoCode.toLowerCase(),
    `ward ${ward.code.toLowerCase()}`,
    ...ward.areas
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 4)
  ];
  const landmarkTokens = landmark
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4);

  const matches: CivicTenderMatch[] = [];
  for (const t of tenders) {
    const hay = `${t.org} ${t.title}`.toLowerCase();
    const isMcgm = hay.includes('municipal corporation of greater mumbai') || hay.includes('mcgm');
    const hitArea = wardTokens.some((tok) => hay.includes(tok));
    const hitLandmark = landmarkTokens.some((tok) => hay.includes(tok));

    if ((isMcgm && hitArea) || hitLandmark) {
      matches.push({
        id: t.id,
        ref: t.ref,
        title: t.title,
        org: t.org,
        url: t.url,
        confidence: hitLandmark ? 'corridor_keyword_match' : 'probable_ward_match'
      });
    }
    if (matches.length >= 3) break;
  }
  return matches;
}
