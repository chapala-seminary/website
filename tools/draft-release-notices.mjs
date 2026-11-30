import release from '../src/data/wayne-draft-release.json' with {type:'json'};
export function addDraftReleaseNotice(root,file,lang){
 if(!release.pages.includes(file)||root.querySelector('[data-cts-wayne-draft]'))return false;
 const target=root.querySelector('main')||root.querySelector('body');if(!target)return false;
 const text=release.notices[lang]||release.notices.en;
 target.insertAdjacentHTML('afterbegin',`<aside class="cts-translation-pending" data-cts-wayne-draft="${release.revision}" lang="${lang}">${text}<a href="mailto:info@chapalaseminary.org">info@chapalaseminary.org</a>.</aside>`);
 const head=root.querySelector('head');if(head&&!head.querySelector('meta[name="robots"]'))head.insertAdjacentHTML('beforeend','<meta name="robots" content="noindex,follow">');
 return true;
}
