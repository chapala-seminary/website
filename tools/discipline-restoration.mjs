/* One pastoral application across CTS discipline material; historical quotations
 * remain intact. Added after language selection, so guidance has one locale. */
import {parse} from 'node-html-parser';
import guidance from '../src/data/discipline-restoration.json' with {type:'json'};
export function addDisciplineGuidance(root, canonical, file, lang) {
 if (/(?:Test|Certificate|Masters|Associate|Honors)\.html$/.test(file)) return false;
 const source=parse(canonical);
 for(const n of source.querySelectorAll('script,style,nav,header.cts-masthead,footer.cts-foot,form,[data-cts-chrome],#cts-register,#greeting'))n.remove();
 if(!guidance.lessonPages.includes(file)&&!/church discipline|discipline of the church|excommunication/i.test(source.text))return false;
 const words=guidance.text[lang]||guidance.text.en;
 if(root.querySelector('[data-cts-discipline-guidance]')||root.text.includes(words))return false;
 const target=root.querySelector('#lesson')||root.querySelector('main')||root.querySelector('.container')||root.querySelector('body');
 if(!target)return false;
 const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 target.insertAdjacentHTML('afterbegin',`<aside class="card" data-cts-discipline-guidance data-cts-draft="machine" lang="${lang}"><p>${esc(words)}</p></aside>`);
 return true;
}
