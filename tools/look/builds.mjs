import { parse, usage, wordsOf } from '../../src/ui/verbs.mjs';
import { pageRequest, pageUrl } from '../../src/ui/agent-verbs.mjs';
import { changes } from './compare.mjs';

export async function compareBuilds(flags,start) {
  const words=wordsOf(flags.verb ?? 'doctor');
  const {name}=pageRequest(words);
  if (name==='look') usage('Compare two saved PNGs with compare FIRST SECOND');
  const builds=[pageUrl(flags.a),pageUrl(flags.b)];
  const answers=[];
  for (const page of builds) {
    const request=parse([...words,'--page',page]);
    const engine=await start(request);
    try {
      const data=await engine.run(request);
      answers.push({at:await engine.context(),data});
    } finally { await engine.close(); }
  }
  const [a,b]=answers, rows=changes(a.data,b.data);
  return {a:a.at,b:b.at,verb:words,summary:{changes:rows.length},rows};
}
