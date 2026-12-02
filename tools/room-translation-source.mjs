import {leaves,translatable,leafKey} from './french-readings-lib.mjs';

// A translated room is paired with its exact English passages and card text.
// Refuse stale pairings instead of attaching old prose to a changed source.
export function validateRoomTranslationSource(anchors,articles,translation,where){
  if(!translation?.sourceLeafKeys)return;
  const whole=anchors.map(anchor=>leafKey(anchor.innerHTML));
  if(JSON.stringify(whole)!==JSON.stringify(translation.sourceBlockKeys))
    throw Error(`${where}: reading source changed; update its paired translation`);
  const actual=anchors.map(anchor=>leaves(anchor).filter(translatable).map(leaf=>leafKey(leaf.innerHTML)));
  if(JSON.stringify(actual)!==JSON.stringify(translation.sourceLeafKeys))
    throw Error(`${where}: reading source changed; update its paired translation`);
  const selectors=['.num .lang-en','h3 .lang-en','.byline .lang-en, .meta .lang-en','p.lang-en'];
  const cards=articles.map(article=>selectors.map(selector=>{
    const node=article.querySelector(selector);
    if(!node)throw Error(`${where}: reading card source is missing`);
    return leafKey(node.innerHTML);
  }));
  if(JSON.stringify(cards)!==JSON.stringify(translation.sourceCardKeys))
    throw Error(`${where}: reading card source changed; update its paired translation`);
}
