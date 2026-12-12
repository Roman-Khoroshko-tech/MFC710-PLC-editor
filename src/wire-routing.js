function wireRoutePoints(route){return Array.isArray(route)?route:route?[route]:[];}

function compactWirePoints(points){
 return points.filter((point,i)=>!i||point.x!==points[i-1].x||point.y!==points[i-1].y);
}
function wireElbow(start,end,x=(start.x+end.x)/2){
 return compactWirePoints([start,{x,y:start.y},{x,y:end.y},end]);
}
function wireSegments(points){
 const segments=[];
 points.slice(1).forEach((end,i)=>{
  const start=points[i],vertical=start.x===end.x;
  const segment={start,end,vertical,axis:vertical?start.x:start.y,
   low:Math.min(vertical?start.y:start.x,vertical?end.y:end.x),
   high:Math.max(vertical?start.y:start.x,vertical?end.y:end.x)};
  const previous=segments.at(-1);
  if(previous?.vertical===vertical&&previous.axis===segment.axis&&
     (previous.high===segment.low||previous.low===segment.high)){
   previous.end=end;previous.low=Math.min(previous.low,segment.low);previous.high=Math.max(previous.high,segment.high);
  }else segments.push(segment);
 });
 return segments;
}
function wireBoxIntersections(points,boxes,padding=7){
 const segments=wireSegments(points);
 return boxes.filter(box=>segments.some(({vertical,axis,low,high})=>vertical?
  axis>box.left-padding&&axis<box.right+padding&&high>box.top-padding&&low<box.bottom+padding:
  axis>box.top-padding&&axis<box.bottom+padding&&high>box.left-padding&&low<box.right+padding));
}
function wireLength(points){
 return wireSegments(points).reduce((length,segment)=>length+segment.high-segment.low,0);
}
function manualWireLegs(start,end,anchors){
 const points=[start,...anchors,end];
 return points.slice(1).map((point,i)=>wireElbow(points[i],point));
}
function wireLeads(start,end){
 const distance=end.x-start.x,lead=distance>0?Math.min(20,distance/3):20;
 return [
  {x:start.x+lead,y:start.y},
  {x:Math.min(end.x,Math.max(2,end.x-lead)),y:end.y}
 ];
}
function connectionPoints(x1,y1,x2,y2,route,{boxes=[],branchX=null}={}){
 const start={x:x1,y:y1},end={x:x2,y:y2};
 const forward=x2>x1;
 const [exit,entry]=wireLeads(start,end);
 const anchors=wireRoutePoints(route);
 if(anchors.length)return compactWirePoints([start,...manualWireLegs(exit,entry,anchors).flat(),end]);

 const middle=(exit.x+entry.x)/2;
 // Keep enough space around the terminal plugs even when blocks touch.
 const trunk=branchX==null?middle:Math.max(exit.x,Math.min(branchX,entry.x));
 const wrap=points=>compactWirePoints([start,...points,end]);
 const direct=wireElbow(exit,entry,trunk);
 const hits=wireBoxIntersections(direct,boxes);
 if(forward&&!hits.length)return wrap(direct);

 const left=Math.min(exit.x,entry.x),right=Math.max(exit.x,entry.x);
 const between=boxes.filter(box=>box.right+7>=left&&box.left-7<=right);
 const top=Math.min(y1,y2,...between.map(box=>box.top))-20;
 const bottom=Math.max(y1,y2,...between.map(box=>box.bottom))+20;
 const lanes=[Math.max(2,top),bottom,...hits.flatMap(box=>[Math.max(2,box.top-12),box.bottom+12])];
 const candidates=lanes.map(y=>compactWirePoints([exit,{x:exit.x,y},{x:entry.x,y},entry]));
 if(forward){
  const xPositions=[exit.x,entry.x,...hits.flatMap(box=>[box.left-12,box.right+12])];
  for(const x of xPositions)if(x>=exit.x&&x<=entry.x)candidates.push(wireElbow(exit,entry,x));
  candidates.push(direct);
 }
 const best=candidates.reduce((best,points)=>{
  const size=wireBoxIntersections(points,boxes).length;
  const length=wireLength(points);
  return !best||size<best.size||(size===best.size&&length<best.length)?{points,size,length}:best;
 },null);
 return wrap(best.points);
}
function wirePath(points,gaps=new Map()){
 let path='M '+points[0].x+' '+points[0].y;
 wireSegments(points).forEach((segment,index)=>{
  const {start,end,vertical,axis,low,high}=segment;
  const cuts=gaps.get(index)??[];
  if(cuts.length){
   const merged=[];
   for(const value of [...cuts].sort((a,b)=>a-b)){
    const cut=[Math.max(low,value-5),Math.min(high,value+5)];
    const previous=merged.at(-1);
    if(previous&&cut[0]<=previous[1])previous[1]=Math.max(previous[1],cut[1]);else merged.push(cut);
   }
   const down=(vertical?end.y-start.y:end.x-start.x)>0;
   if(!down)merged.reverse();
   for(const gap of merged){
    const a=gap[down?0:1],b=gap[down?1:0];
    path+=(vertical?' V '+a+' M '+axis+' '+b:' H '+a+' M '+b+' '+axis);
   }
  }
  path+=(vertical?' V '+end.y:' H '+end.x);
 });
 return path;
}
function connectionPath(x1,y1,x2,y2,route){
 return wirePath(connectionPoints(x1,y1,x2,y2,route));
}
function validWireRoute(route){return !!route&&(Array.isArray(route)?route.length<=40&&route.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)):Number.isFinite(route.x)&&Number.isFinite(route.y));}
function insertWireWaypoint(node,key,point,geometry){
 const points=wireRoutePoints(node.wireRoutes?.[key]).map(p=>({...p}));if(points.length>=40)return false;
 const [x1,y1,x2,y2]=geometry;let best=Infinity,index=0;
 const [exit,entry]=wireLeads({x:x1,y:y1},{x:x2,y:y2});
 manualWireLegs(exit,entry,points).forEach((leg,i)=>{
  for(const {vertical,axis,low,high} of wireSegments(leg)){
   const value=vertical?point.y:point.x,extent=Math.max(low,Math.min(high,value));
   const distance=Math.hypot((vertical?point.x:point.y)-axis,value-extent);
   if(distance<best){best=distance;index=i;}
  }
 });
 points.splice(index,0,{x:point.x,y:point.y});node.wireRoutes??={};node.wireRoutes[key]=points;return true;
}
function perpendicularWireCrossing(vertical,horizontal){
 return vertical.axis>horizontal.low&&vertical.axis<horizontal.high&&horizontal.axis>vertical.low&&horizontal.axis<vertical.high;
}
function wireLinesCross(a,b){
 const first=wireSegments(a),second=wireSegments(b);
 return first.some(line=>second.some(other=>line.vertical!==other.vertical&&
  (line.vertical?perpendicularWireCrossing(line,other):perpendicularWireCrossing(other,line))));
}

function wireCrossingGaps(wires){
 const horizontal=[],vertical=[];
 for(const wire of wires){
  wire.gaps=new Map();
  wireSegments(wire.points).forEach((segment,index)=>{
   (segment.vertical?vertical:horizontal).push({...segment,wire,index});
  });
 }
 for(const line of vertical){
  const gaps=[];
  for(const other of horizontal){
   if(line.wire.net===other.wire.net)continue;
   if(perpendicularWireCrossing(line,other)&&other.axis>line.low+5&&other.axis<line.high-5)gaps.push(other.axis);
  }
  if(gaps.length)line.wire.gaps.set(line.index,gaps);
 }
}

function wireJunctions(wires){
 const nets=new Map();
 for(const wire of wires){
  if(!nets.has(wire.net))nets.set(wire.net,[]);
  nets.get(wire.net).push(wire.points);
 }
 const junctions=[];
 for(const paths of nets.values()){
  if(paths.length<2)continue;
  const segments=paths.flatMap(wireSegments);
  const candidates=new Map(paths.flat().map(point=>[point.x+'|'+point.y,point]));
  for(const point of candidates.values()){
   const rays=new Set();
   for(const {vertical,axis,low,high} of segments){
    const position=vertical?point.y:point.x;
    if(axis!==(vertical?point.x:point.y)||position<low||position>high)continue;
    if(position>low)rays.add(vertical?'up':'left');
    if(position<high)rays.add(vertical?'down':'right');
   }
   if(rays.size>=3)junctions.push(point);
  }
 }
 return junctions;
}
