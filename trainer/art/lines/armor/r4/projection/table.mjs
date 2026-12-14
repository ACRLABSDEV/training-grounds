function pair(v){
 return v?v.map(n=>Math.round(n)||0).join(", "):"—"
}
function row(...values){
 return "| "+values.join(" | ")+" |"
}
function ratio(n,d){
 return d?Math.round(100*n/d)+"%":"—"
}
export function table(poses,hashes,arg,flags){
 const lines=[
   "# Play projection at 3456 × 2234",
   "",
   "Coordinates start at the upper left. Positive y points down. Each axis pair is the projected displacement of one local unit from the socket. Angles in preview commands use Three.js XYZ degrees.",
   "",
   "Run `node art/lines/armor/r4/projection/project.mjs "+[arg,...flags].join(" ")+"` from the project root.",
   "",
   row("Pose","Socket","Origin","+X","+Y","+Z","Prop center","Visible","Over dummy","Open"),
   row("---","---","---","---","---","---","---","---","---","---")
 ]
 for(const [k,p] of Object.entries(poses)){
   for(const [name,asset] of [["hand_r","mace"],["hand_l","axe"],["back","ranged"]]){
     const s=p.sockets[name],a=p.pixels[asset]
     lines.push(row(k,name,pair(s.origin),pair(s.X),pair(s.Y),pair(s.Z),pair(a?.centroid),a?a.visible+"/"+a.total:"—",a?ratio(a.overTarget,a.total):"—",a?ratio(a.open,a.total):"—"))
   }
 }
 lines.push("","Prop centers use projected pixel centroids before occlusion. The hand props include triangles whose mean model-space Z is at least 0.387, an approximation for their heads. The back prop uses its full silhouette. Visible counts unobstructed pixel centers. Over dummy includes all projected pixels against the target, whether visible or hidden. Open counts the visible percentage off the dummy.","",
   row("Pose","Head joint","Helm","Left joint","Left plate","Right joint","Right plate"),
   row("---","---","---","---","---","---","---"))
 for(const [k,p] of Object.entries(poses)){
   const j=p.joints,m=p.pixels
   lines.push(row(k,pair(j.head),pair(m.helm?.centroid),pair(j.pauldron_l),pair(m.left?.centroid),pair(j.pauldron_r),pair(m.right?.centroid)))
 }
 lines.push("","Joints report the projected bone origins. Helm and plates use the centroids exposed on the equipped warrior before props or the target are drawn. IDs in the overlay use orange for the main hand, cyan for the off hand, pink for the back prop, yellow for the helm, light blue for the shoulders, purple for the cloak and gray for the target.","")
 lines.push(row("Pose","Axe to head","Axe to plates","Mace to head","Mace to plates","Between props","Best edge shift"),
   row("---","---","---","---","---","---","---"))
 for(const [k,p] of Object.entries(poses)){
   const g=p.pixels.gaps,m=p.pixels.alignment
   const amount=s=>!s?"—":s.overlap?s.overlap+" px² overlap":s.px+" px"
   lines.push(row(k,...[g.axeHead,g.axeShoulder,g.maceHead,g.maceShoulder,g.between].map(amount),pair(m?.actor?.offset)))
 }
 lines.push("","Gaps are the shortest distance between projected pixel squares. Overlap counts their shared pixels before depth testing. Head includes the helm and hair. Plates include both shoulders. The last column reports the translation within ±4 pixels that maximizes the captured RGB difference across the projected actor boundary. See `centers.json` for each prop and `boxes.md` for material shares.","")
 lines.push(row("Asset","SHA-256"),row("---","---"))
 for(const [file,sha] of Object.entries(hashes))lines.push(row(file,"`"+sha+"`"))
 return lines.join("\n")+"\n"
}
