const fs = require("node:fs");
const path = require("node:path");
const target = "public-site";
fs.mkdirSync(target, {recursive:true});
for(const file of ["index.html","policy.html","offer.html","i18n.js","web-auth.js","vk-analytics.js"]){
  fs.copyFileSync(file,path.join(target,file));
}
fs.cpSync("assets",path.join(target,"assets"),{recursive:true,filter(file){
  const stat=fs.lstatSync(file);
  if(stat.isSymbolicLink()||path.basename(file).startsWith("."))return false;
  return stat.isDirectory()||/\.(?:png|jpe?g|webp|avif|gif|svg|ico|mp[34]|mov|webm|woff2?|ttf|css)$/i.test(file)||
    ["assets/santa-greeting.js","assets/parody-greeting.js","assets/composer.js","assets/tus.min.js","assets/lucide.min.js","assets/lucide.LICENSE.txt","assets/supabase.js"].includes(file);
}});
