import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import appCss from "../styles.css?url";

const APP_NAME = "Ship-Wrekt";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      { name: "theme-color", content: "#07090b" },
    ],
    links: [
      { rel: "icon", href: "/favicon.ico?v=2", sizes: "any" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=2" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=2" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
    ],
  }),
  component: () => (
    <html lang="en" suppressHydrationWarning>
      <head>
        <style>{`
          html, body { margin: 0; height: 100%; background: #07141c; color: #e7eef2; }
          .overlay { position: absolute; inset: 0; z-index: 30; transform: translateZ(0); }
          canvas { background: #07141c; }
          .scrim, .scrim .panel, .scrim input, .scrim button { pointer-events: auto; }
          .panel { width: min(26rem, calc(100% - 32px)); margin: 16px auto; padding: 22px 18px 16px; border-radius: 18px; background: #121f28; }
          .load-bar { position: relative; margin-top: 20px; min-height: 52px; border-radius: 12px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: rgb(255 255 255 / 8%); }
          .load-fill { position: absolute; inset: 0; transform: scaleX(0); transform-origin: left center; background: #d7dde4; }
          .load-label { position: relative; z-index: 1; font-weight: 600; font-size: 1.05rem; color: #e7eef2; }
          .load-label-ink { position: absolute; inset: 0; z-index: 2; display: flex; align-items: center; justify-content: center; color: #121417; clip-path: inset(0 100% 0 0); }
        `}</style>
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var t0=performance.now();window.__bootAt=t0;var words=["Alpha","Bravo","Charlie","Delta","Echo","Foxtrot","Golf","Hotel","India","Juliet","Kilo","Lima","Mike","November","Oscar","Papa","Quebec","Romeo","Sierra","Tango","Uniform","Victor","Whiskey","Xray","Yankee","Zulu"];function paint(word,code){word=String(word).replace(/-/g,"").slice(0,12);code=String(code).toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,3)||"100";window.__word=word;window.__code=code;var w=document.getElementById("ship-word");var c=document.getElementById("ship-code");if(w)w.value=word;if(c)c.value=code;}function rollName(){paint(words[Math.floor(Math.random()*words.length)],String(Math.floor(Math.random()*1000)).padStart(3,"0"));}var word="",code="";try{var saved=JSON.parse(localStorage.getItem("keelwake-signs")||"{}");if(saved.you&&saved.you.name){var cut=String(saved.you.name).lastIndexOf("-");word=cut>0?saved.you.name.slice(0,cut):saved.you.name;code=saved.you.hull||(cut>0?saved.you.name.slice(cut+1):"");}}catch(e){}if(!word){rollName();try{var book=JSON.parse(localStorage.getItem("keelwake-signs")||"{}");book.you={name:window.__word+"-"+window.__code,hull:window.__code};localStorage.setItem("keelwake-signs",JSON.stringify(book));}catch(e){}}else paint(word,code);document.addEventListener("click",function(e){var t=e.target;if(!t||!t.closest||!t.closest(".name-roll"))return;if(window.__bootOwned)return;e.preventDefault();rollName();},true);document.addEventListener("input",function(e){var t=e.target;if(!t||!t.id)return;if(t.id==="ship-word")window.__word=t.value;if(t.id==="ship-code")window.__code=t.value;},true);function tick(){if(window.__bootOwned)return;var elapsed=performance.now()-t0;var n=elapsed<900?(elapsed/900)*25:elapsed<3900?25+((elapsed-900)/3000)*50:Math.min(95,75+((elapsed-3900)/6000)*20);n=Math.round(n);window.__loadLead=n;var labels=document.querySelectorAll(".load-label");for(var i=0;i<labels.length;i++)labels[i].textContent="Loading.. "+n+"%";var ink=document.querySelector(".load-label-ink");if(ink)ink.style.clipPath="inset(0 "+(100-n)+"% 0 0)";var fill=document.querySelector(".load-fill");if(fill)fill.style.transform="scaleX("+(n/100)+")";requestAnimationFrame(tick);}requestAnimationFrame(tick);})();`,
          }}
        />
        <Scripts />
      </body>
    </html>
  ),
});
