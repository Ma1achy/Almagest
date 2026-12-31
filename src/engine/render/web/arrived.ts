import { broken } from '../../../core/result';
import { FRAME_POINT_WORDS, type PackedWebLight, type WebLightUpdate } from '../picture/contract';
import { editsAfter, editsAnew } from '../picture/row-edits';

// source: OURS, a list that grows makes room once for several tiles
const SPARE = 1.5;

export function webLightAfter(had: PackedWebLight | undefined, { revision, generalCandidates, ...news }: WebLightUpdate): PackedWebLight {
  const bands = news.bands ?? had?.bands, count = news.count ?? had?.count;
  if (!bands || count === undefined || !(news.rows ?? had)) broken('The first web light update must carry bands and points');
  const base = { revision, generalCandidates, bands, count, hasOpaque: false }, whole = editsAnew((had?.edits?.turn ?? 0) + 1);
  if (!news.rows || !news.runs) return { ...base, data: news.rows ?? had!.data, ...had && !news.rows && !news.bands ? { id: had.id, edits: had.edits } : { id: {}, edits: whole } };
  if (!had) broken('Runs of web light need the list they change');
  let { data } = had;
  if (data.length < count * FRAME_POINT_WORDS) {
    data = new Float32Array(Math.ceil(SPARE * count) * FRAME_POINT_WORDS);
    data.set(had.data);
  }
  let from = 0;
  for (const { first, count: n } of news.runs) {
    data.set(news.rows.subarray(from, from + n * FRAME_POINT_WORDS), first * FRAME_POINT_WORDS);
    from += n * FRAME_POINT_WORDS;
  }
  if (news.bands || !had.edits) return { ...base, data, id: {}, edits: whole };
  return { ...base, data, id: had.id, edits: editsAfter(had.edits, news.runs) };
}
