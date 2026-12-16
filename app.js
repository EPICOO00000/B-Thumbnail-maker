import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { TransformControls } from './vendor/controls/TransformControls.js';
import { GLTFExporter } from './vendor/exporters/GLTFExporter.js';
import { loadAssets, blockDefs, assetData, textures, toolNames, toolIcon, textureURL, makeTool, makeLamp, makeBlock, pixelTexture, toolTextureName, setToolLighting, packTextures, decode64, catalog, itemDefs, blockIcon, fallbackIcon, renderAssetThumbnail, resolveBlock, baseTexture, updateAssetAnimations, getBlockPrototype } from './lib/assets.js';
import { VoxelWorld, createTree, createRock } from './lib/world.js';
import { JOINTS, createCharacter, copyPose, neutralPose, presetPose, applyPose, equip } from './lib/character.js';
import { PARTICLE_TYPES, createEmitter, setEmitterTexture, createImageObject, fxIcon } from './lib/fx.js';
import { parseModel, voxelise } from './lib/importers.js';
import { setWaterTime, updateWaterEnv } from './lib/water.js';
import { readSchematicFile } from './lib/schematics.js';
import { isBloxdschem } from './lib/bloxdschem.js';
import { loadPrefabs, prefabAssets, prefabCells } from './lib/prefabs.js';
import { apply as applyBrush, topAt, BRUSH_TOOLS, BRUSH_LABELS } from './lib/terrain-brush.js';
import { generateTerrain } from './lib/terrain-gen.js';
import { wearArmor, armorSpec, ARMOR_SETS, ARMOR_SLOTS } from './lib/armor.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const clone=v=>JSON.parse(JSON.stringify(v));
const deg=THREE.MathUtils.degToRad, rad=THREE.MathUtils.radToDeg, clamp=THREE.MathUtils.clamp;
const icon=(name)=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const PANEL_CLASS={library:'panel-library',inspector:'panel-inspector'};
let toastTimer;
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3400);}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function safeName(name){return String(name).replace(/[^\w .-]/g,'_').slice(0,64)||'scene';}
function readDataURL(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});}
function transformOf(root){return{position:root.position.toArray(),rotation:[root.rotation.x,root.rotation.y,root.rotation.z],scale:root.scale.toArray()};}
function setTransform(root,t){root.position.fromArray(t.position);root.rotation.set(...t.rotation);root.scale.fromArray(t.scale);root.updateMatrixWorld(true);}

async function main(){
  await loadAssets(p=>{$('#load-progress').style.width=(p*100)+'%';});
  loadPrefabs();
  $('#load-message').textContent='Arranging the maple clearing…';
  const viewport=$('#viewport'),canvas=$('#scene');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(45,1,.1,4000);
  const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.dampingFactor=.09;orbit.minDistance=1.2;orbit.maxDistance=1600;orbit.maxPolarAngle=Math.PI*.495;
  camera.position.set(15,12,19);orbit.target.set(0,1.5,0);orbit.update();
  const sun=new THREE.DirectionalLight(0xffe6b9,3.1);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.025;sun.shadow.bias=-.00008;
  Object.assign(sun.shadow.camera,{left:-70,right:70,top:70,bottom:-70,near:.5,far:300});sun.shadow.camera.updateProjectionMatrix();
  const hemi=new THREE.HemisphereLight(0xe8f4f5,0x84917c,1.5);scene.add(sun,sun.target,hemi);
  const light={az:-38,el:42,power:3.1,fill:1.5,color:'#ffe6b9',sky:'#c5d6d3',shadows:true,soft:true,fog:true,toolLit:false,preset:'golden'};
  const LIGHTS={
    golden:{az:-38,el:42,power:3.1,fill:1.5,color:'#ffe6b9',sky:'#c5d6d3'},
    day:{az:25,el:65,power:3.1,fill:1.7,color:'#fffaf0',sky:'#c2dce8'},
    night:{az:-65,el:38,power:.95,fill:.38,color:'#9bbaff',sky:'#263947'},
    studio:{az:-25,el:52,power:2.8,fill:1.85,color:'#ffffff',sky:'#d1d4cb'},
  };
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(1250,1250),new THREE.MeshStandardMaterial({color:0xabb9a9,roughness:1}));floor.rotation.x=-Math.PI/2;floor.position.y=-3.04;floor.receiveShadow=true;scene.add(floor);
  const world=new VoxelWorld().generate();scene.add(world.group);
  const objectGroup=new THREE.Group();objectGroup.name='Scene objects';scene.add(objectGroup);
  const helpers=new THREE.Group();helpers.name='Editor guides';scene.add(helpers);
  const grid=new THREE.GridHelper(60,60,0x829d83,0xaabdae);grid.position.y=-3.015;grid.material.transparent=true;grid.material.opacity=.4;grid.visible=false;helpers.add(grid);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.67,.685,48),new THREE.MeshBasicMaterial({color:0xe0f7a3,transparent:true,opacity:.75,depthWrite:false,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;helpers.add(ring);
  const selectionBox=new THREE.BoxHelper(new THREE.Object3D(),0xd4ef9a);selectionBox.material.transparent=true;selectionBox.material.opacity=.45;selectionBox.visible=false;helpers.add(selectionBox);
  const sunGuide=new THREE.DirectionalLightHelper(sun,1.1,0xffdd7f);sunGuide.visible=false;helpers.add(sunGuide);
  const gizmo=new TransformControls(camera,canvas);gizmo.setSize(.85);helpers.add(gizmo);
  const objects=[];let selected=null,serial=0,frames=0;
  const state={mode:'select',scope:'root',joint:'head',toolAction:'place',category:'blocks',block:'grass',inspector:'object',clean:false,libraryPage:0,libraryGroup:'',libraryAdvanced:false};
  let importBusy=false,skinThumb='',sceneName='Maple clearing';
  // Custom visuals: an optional skybox image (data URL) and per-block-type texture overrides.
  let skyboxTex=null,skyboxURL=null;const customBlockTex=new Map();
  // Imported image registry for FX.
  let particleTexDefault='';
  const imageAssets=[];
  const history=[],future=[];

  function pushHistory(label,undo,redo){const entry={label,undo,redo};history.push(entry);if(history.length>60)history.shift();future.length=0;historyUI();return entry;}
  function historyUI(){$('#undo').disabled=!history.length;$('#redo').disabled=!future.length;}
  function undo(){const a=history.pop();if(!a)return;a.undo();future.push(a);refreshAll();toast('Undid '+a.label);}
  function redo(){const a=future.pop();if(!a)return;a.redo();history.push(a);refreshAll();toast('Redid '+a.label);}
  function heldOf(c){const item=c?.mount.children[0];return item?transformOf(item):null;}
  function setHeld(c,t){const item=c?.mount.children[0];if(item&&t){setTransform(item,t);c.heldTransform=clone(t);}}
  function poseState(r){return{transform:transformOf(r.root),pose:r.character?copyPose(r.character.displayPose):null,held:heldOf(r.character)};}
  function actorSnapshot(r){return poseState(r);}
  function applyActorState(r,s){setTransform(r.root,s.transform);if(r.character){r.character.pose=copyPose(s.pose);applyPose(r.character,s.pose);setHeld(r.character,s.held);}}
  function restoreActor(r,s){applyActorState(r,s);if(r.character)r.character.manual=true;refreshInspector();}
  function finishInputEdit(){const el=document.activeElement;if(el?.dataset?.actorInput==='true')el.blur();}
  function selectedTarget(){if(!selected)return null;const c=selected.character;if(c&&state.scope==='part')return c.joints[state.joint];if(c&&state.scope==='held')return c.mount.children[0]||selected.root;return selected.root;}
  function targetLabel(){if(!selected)return 'Nothing selected';if(selected.character){if(state.scope==='part')return JOINTS[state.joint];if(state.scope==='held')return selected.character.tool;return 'Whole player';}return selected.name;}
  function setScope(scope,joint=state.joint){
    if(!selected?.character)scope='root';
    if(scope==='held'&&!selected.character.mount.children.length){toast('Equip a tool before selecting the held item.');scope='root';}
    state.scope=scope;state.joint=JOINTS[joint]?joint:'head';$('#joint-select').value=state.joint;
    setMode(state.mode);refreshInspector();
  }
  function syncTargetToActor(){
    const c=selected?.character;if(!c)return;
    if(state.scope==='part'){c.pose[state.joint]=['x','y','z'].map(a=>rad(c.joints[state.joint].rotation[a]));c.preset='custom';applyPose(c,c.pose);}
    else if(state.scope==='held')c.heldTransform=heldOf(c);
  }
  function equipTool(r,name){
    if(!r?.character)return;const c=r.character,old=c.tool,before=heldOf(c);prepEdit(r);equip(c,name);const after=heldOf(c);
    const restore=(tool,held)=>{equip(c,tool);setHeld(c,held);if(selected===r){if(tool==='none'&&state.scope==='held')state.scope='root';setMode(state.mode);refreshInspector();}};
    pushHistory('equip '+name,()=>restore(old,before),()=>restore(name,after));if(name==='none'&&state.scope==='held')state.scope='root';setMode(state.mode);refreshInspector();
  }

  function recordActorChange(r,before,label){
    if(JSON.stringify(before)===JSON.stringify(poseState(r)))return;
    const after=actorSnapshot(r);pushHistory(label,()=>restoreActor(r,before),()=>restoreActor(r,after));
  }
  function prepEdit(r=selected){if(!r)return;if(r.character){r.character.pose=copyPose(r.character.displayPose);r.character.manual=true;}}

  function register(root,type,name,extra={}){
    const rec={id:'object-'+(++serial),type,name,root,rotationMode:'shortest',...extra};root.name=name;root.userData.studioId=rec.id;
    objectGroup.add(root);objects.push(rec);return rec;
  }
  function attachRecord(r){if(!objects.includes(r))objects.push(r);objectGroup.add(r.root);selectObject(r);}
  function detachRecord(r){objectGroup.remove(r.root);const idx=objects.indexOf(r);if(idx>=0)objects.splice(idx,1);if(selected===r)selectObject(objects.find(o=>o.character)||objects[0]||null);else refreshAll();}
  function added(r){selectObject(r);showInspector('object');pushHistory('add '+r.name,()=>detachRecord(r),()=>attachRecord(r));toast(r.name+' added');}
  function spawnPosition(){const x=clamp(Math.round(orbit.target.x)+2,-7,7),z=clamp(Math.round(orbit.target.z)+2,-5,5);return new THREE.Vector3(x,world.heightAt(x,z),z);}
  function addBob(position,name='Bob'){
    const character=createCharacter(name);const r=register(character.root,'character',name,{character});character.root.position.copy(position);equip(character,'Diamond Pickaxe');return r;
  }
  function addProp(type,position,options={}){
    if(type==='block')options={...options,block:resolveBlock(options.block||'grass')||options.block};
    let root,em=null;
    if(type==='particles'){em=createEmitter(options.ptype||'fire');root=em.root;}
    if(type==='tree')root=createTree(!!options.autumn);
    if(type==='rock')root=createRock();
    if(type==='lamp')root=makeLamp();
    if(type==='tool')root=makeTool(options.asset,1.2);
    if(type==='block')root=makeBlock(options.block||'grass');
    if(!root)throw new Error('Unknown prop type: '+type);
    const r=register(root,type,options.name||root.name,em?{options,emitter:em}:{options});root.position.copy(position);if(type==='tool')root.position.y+=.65;return r;
  }
  const bob=addBob(new THREE.Vector3(1,1,1),'Bob');bob.root.rotation.y=.2;
  const tree1=addProp('tree',new THREE.Vector3(-4,1,-4));tree1.root.scale.setScalar(.88);
  const tree2=addProp('tree',new THREE.Vector3(4,2,-4),{name:'Maple tree 02'});tree2.root.scale.setScalar(.82);
  const tree3=addProp('tree',new THREE.Vector3(-7,1,-.5),{autumn:true});tree3.root.scale.setScalar(.62);
  addProp('lamp',new THREE.Vector3(3.2,1,2.6));
  for(const[x,z,name]of[[4.8,.9,'Diamond Sword'],[5.4,-.5,'Diamond Axe']]){
    const stand=addProp('block',new THREE.Vector3(x,1.375,z),{block:'log',name:name+' stand'});stand.root.scale.setScalar(.75);
    addProp('tool',new THREE.Vector3(x,1.75,z),{asset:name});
  }
  function updateLight(){
    const az=deg(light.az),el=deg(light.el),distance=36;
    sun.position.set(Math.sin(az)*Math.cos(el)*distance,Math.sin(el)*distance,Math.cos(az)*Math.cos(el)*distance);
    sun.target.position.set(0,1,0);sun.target.updateMatrixWorld();sun.color.set(light.color);sun.intensity=light.power;hemi.intensity=light.fill;
    scene.background=skyboxTex||new THREE.Color(light.sky);floor.material.color.set(light.sky).multiplyScalar(.88);
    // Wide, fixed fog range: an atmospheric tint at long range only — everything
    // always renders regardless of distance.
    scene.fog=light.fog?new THREE.Fog(light.sky,150,1200):null;viewport.classList.toggle('night-scene',light.fill<.6);
    updateWaterEnv({sunDir:sun.position,sky:light.sky,fog:scene.fog?{color:light.sky,near:scene.fog.near,far:scene.fog.far}:null});
    if(renderer.shadowMap.enabled!==light.shadows||renderer.shadowMap.type!==(light.soft?THREE.PCFSoftShadowMap:THREE.PCFShadowMap)){
      renderer.shadowMap.enabled=light.shadows;renderer.shadowMap.type=light.soft?THREE.PCFSoftShadowMap:THREE.PCFShadowMap;
      scene.traverse(o=>{if(o.material)for(const m of (Array.isArray(o.material)?o.material:[o.material]))m.needsUpdate=true;});
    }
    sun.castShadow=light.shadows;sunGuide.update();setToolLighting(light.toolLit,scene);
    $('#sun-handle').style.left=((light.az+180)/360*100)+'%';$('#sun-handle').style.top=((90-light.el)/85*78+6)+'%';
  }
  function syncLightUI(){
    for(const[id,key,fmt]of [['sun-az','az',v=>Math.round(v)+'°'],['sun-el','el',v=>Math.round(v)+'°'],['sun-power','power',v=>v.toFixed(1)],['fill-power','fill',v=>v.toFixed(1)]]){
      $('#'+id).value=light[key];$('#'+id+'-value').textContent=fmt(light[key]);
    }
    $('#tool-shading').checked=light.toolLit;$('#sun-color').value=light.color;$('#sky-color').value=light.sky;$('#shadows').checked=light.shadows;$('#soft-shadow').checked=light.soft;$('#show-fog').checked=light.fog;
    $$('[data-light]').forEach(b=>b.classList.toggle('active',b.dataset.light===light.preset));
  }
  // ── Skybox image: any picture becomes the sky; equirectangular panoramas wrap seamlessly. ──
  function setSkybox(url){
    if(!url){if(skyboxTex)skyboxTex.dispose();skyboxTex=null;skyboxURL=null;$('#skybox-clear').hidden=true;updateLight();return Promise.resolve();}
    return new THREE.TextureLoader().loadAsync(url).then(tex=>{
      if(skyboxTex)skyboxTex.dispose();
      tex.colorSpace=THREE.SRGBColorSpace;tex.mapping=THREE.EquirectangularReflectionMapping;tex.anisotropy=4;
      skyboxTex=tex;skyboxURL=url;$('#skybox-clear').hidden=false;updateLight();
    });
  }
  // ── Custom block textures: simple cube blocks swap their six face maps for your PNG. ──
  function blockTexEligible(id){const d=blockDefs[id];return !!d&&d.available&&d.fullCube&&!d.water&&id!=='water'&&!d.animation?.length&&!d.faceAnimations?.some(Boolean);}
  function applyBlockTexture(id,url){
    return new THREE.TextureLoader().loadAsync(url).then(img=>{
      const proto=getBlockPrototype(id),tex=pixelTexture(img);
      const entry=customBlockTex.get(id)||{url:null,orig:null,tex:null};
      if(!entry.orig)entry.orig=proto.materials.map(m=>m.map);
      if(entry.tex&&entry.tex!==tex)entry.tex.dispose();
      entry.url=url;entry.tex=tex;customBlockTex.set(id,entry);
      for(const m of proto.materials){m.map=tex;m.needsUpdate=true;}
      syncBlockTexUI();
    });
  }
  function clearBlockTexture(id){
    const entry=customBlockTex.get(id);if(!entry)return;
    const proto=getBlockPrototype(id);
    (entry.orig||[]).forEach((t,i)=>{const m=proto.materials[i];if(m){m.map=t;m.needsUpdate=true;}});
    if(entry.tex)entry.tex.dispose();
    customBlockTex.delete(id);syncBlockTexUI();
  }
  function syncBlockTexUI(){const btn=$('#block-texture-clear');if(btn)btn.hidden=!customBlockTex.has(state.block);}
  function setCamera(sample){if(!sample)return;camera.position.copy(sample.position);orbit.target.copy(sample.target);camera.fov=sample.fov;camera.updateProjectionMatrix();camera.lookAt(sample.target);}
  const terrainCfg={tool:'raise',biome:'temperate',radius:6,strength:2,falloff:'smooth',depth:3,seed:'studio'};
  function setMode(mode){
    if(state.scope==='part'&&['translate','scale'].includes(mode)){mode='rotate';toast('Body parts rotate at fixed joints. Choose Whole player to move or scale.');}
    state.mode=mode;$$('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
    gizmo.detach();const target=selectedTarget();if(target&&['translate','rotate','scale'].includes(mode)){gizmo.attach(target);gizmo.setMode(mode);gizmo.setSpace(mode==='translate'&&state.scope!=='held'?'world':'local');}
    hover.visible=false;const building=mode==='build'||mode==='erase',terrain=mode==='terrain';$('#build-badge').hidden=!(building||terrain);
    $('#build-badge').textContent=mode==='erase'?'Remove blocks · click any block':terrain?BRUSH_LABELS[terrainCfg.tool]+' brush · drag over terrain':'Placing '+blockDefs[state.block].label+' · right-click to erase';
    $('#viewport-hint').innerHTML=(building||terrain)?(mode==='erase'?'Click a block to remove <b>·</b> Ctrl+Z to undo <b>·</b> V to select':terrain?'Left-drag sculpts <b>·</b> Right-drag turns the camera <b>·</b> Each stroke is one undo step':'Click to place <b>·</b> Right-click to erase <b>·</b> V to select'):mode==='rotate'?'Drag a colored ring <b>·</b> XYZ angles in inspector':'Drag to orbit <b>·</b> Click a block, part or item <b>·</b> E to rotate';
    $('#place-blocks').classList.toggle('active',mode==='build');$('#erase-blocks').classList.toggle('active',mode==='erase');$('#terrain-toggle').classList.toggle('active',terrain);
    $('#terrain-panel').hidden=!terrain;
    if(terrain){orbit.mouseButtons={LEFT:null,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.ROTATE};orbit.touches={ONE:null,TWO:THREE.TOUCH.DOLLY_PAN};}
    else{orbit.mouseButtons={LEFT:THREE.MOUSE.ROTATE,MIDDLE:THREE.MOUSE.DOLLY,RIGHT:THREE.MOUSE.PAN};orbit.touches={ONE:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN};}
    canvas.style.cursor=(building||terrain)?'crosshair':'default';
  }
  function selectObject(r,scope='root',joint=state.joint){finishInputEdit();selected=r;state.scope=r?.character?scope:'root';state.joint=joint;$('#joint-select').value=joint;refreshOutliner();refreshInspector();setMode(['build','erase'].includes(state.mode)?'select':state.mode);}
  function showInspector(tab){$('.inspector-scroll').scrollTop=0;state.inspector=tab;$$('[data-inspector]').forEach(b=>b.classList.toggle('active',b.dataset.inspector===tab));for(const n of ['object','light','camera'])$('#inspect-'+n).hidden=n!==tab;syncDock();}
  function refreshOutliner(){
    const host=$('#outliner');host.replaceChildren();$('#obj-count').textContent=objects.length+1;
    const terrain=document.createElement('button');terrain.className='object-row';terrain.innerHTML=icon('grid')+'<span>Terrain</span><small>BLOCKS</small>';terrain.title='Select an individual block in the viewport';terrain.onclick=()=>{state.category='blocks';refreshLibrary();setMode('select');toast('Click a block to select it, or use Place / Remove in the library.');};host.append(terrain);
    for(const r of objects){
      const b=document.createElement('button');b.className='object-row'+(r===selected?' active':'');b.dataset.object=r.id;
      b.innerHTML=icon(r.character?'person':r.type==='lamp'?'sun':'cube');
      const label=document.createElement('span');label.textContent=r.name;b.append(label);
      if(r===selected){const s=document.createElement('small');s.textContent='SELECTED';b.append(s);}
      b.onclick=()=>{selectObject(r);showInspector('object');};b.ondblclick=()=>focusObject(r);host.append(b);
    }
  }
  function refreshInspector(){
    const r=selected;$('#object-empty').hidden=!!r;$('#object-controls').hidden=!r;$('#selection-type').textContent=r?(state.scope==='part'?'BODY PART':state.scope==='held'?'HELD ITEM':r.type.toUpperCase()):'NOTHING';
    $('#selected-target').textContent=r?(r.character?r.name+' · '+targetLabel():r.name):'Click a block, tool or player';
    if(!r)return;
    if(r.character&&state.scope==='held'&&!r.character.mount.children.length)state.scope='root';
    const target=selectedTarget(),part=state.scope==='part';
    $('#object-name').value=r.name;$('#object-kind').textContent=r.character?'Classic skin · recreated rig':r.type==='import'?'Your imported model':r.type==='voxel'?'Converted voxel model':r.type==='tool'?(itemDefs[r.options.asset]?.sprite?'Textured inventory sprite':'Original source geometry'):r.type==='block'?'Individual editable block':'Scene prop';
    $('#object-icon').innerHTML=r.character&&skinThumb?`<img src="${skinThumb}" alt="Bob">`:icon(r.type==='lamp'?'sun':'cube');
    $('#target-name').textContent=targetLabel();$('#scope-actions').hidden=!r.character;
    for(const[id,scope]of[['whole-player','root'],['pose-part','part'],['scope-held','held']])$('#'+id).classList.toggle('active',state.scope===scope);
    $('#scope-held').disabled=!r.character?.mount.children.length;$('#select-held-tool').disabled=!r.character?.mount.children.length;
    $('#drop-ground').disabled=state.scope!=='root';$('#delete-object').title=state.scope==='held'?'Remove held item':part?'Choose Whole player to delete the character':'Delete selected object';
    for(let i=0;i<3;i++){const axis='xyz'[i];$('#obj-'+axis).value=target.position.getComponent(i).toFixed(2);$('#obj-'+axis).disabled=part;$('#rot-'+axis).value=rad(target.rotation[axis]).toFixed(1);}
    $('#obj-scale').value=target.scale.x.toFixed(2);$('#obj-scale').disabled=part;$('#char-controls').hidden=!r.character;$('#model-controls').hidden=!['import','voxel'].includes(r.type);
    const tool=r.type==='tool'?r.options.asset:(r.character&&!part&&r.character.tool!=='none'?r.character.tool:null),texture=tool?toolTextureName(tool):r.type==='block'?blockDefs[resolveBlock(r.options.block)]?.icon:null;
    $('#texture-preview').hidden=!texture||!textureURL(texture);if(texture&&textureURL(texture)){const meta=catalog.textureMeta[texture]||{};$('#texture-image').src=textureURL(texture);$('#texture-image').alt=meta.name||texture;$('#texture-filename').textContent=meta.name||texture+'.png';$('#download-texture').dataset.texture=texture;$('#tool-shading-row').hidden=!tool;$('#tool-shading').checked=light.toolLit;$('#texture-preview p').textContent=meta.kind==='palette-tint'?'Original grayscale art + the game’s equipment color palette.':meta.kind==='model-image'?'Texture extracted from the source model.':tool?'Original PNG colors are preserved by default.':'Source texture / inventory icon; individual block faces can differ.';}
    if(r.character){
      $('#held-tool').value=r.character.tool;$('#show-joints').checked=r.character.markers.visible;refreshJointUI();
      for(const s of ARMOR_SLOTS){const sel=$('#armor-'+s);if(sel)sel.value=r.character.armor?.[s]||'';}
      $$('[data-pose]').forEach(b=>b.classList.toggle('active',b.dataset.pose===r.character.preset));
    }
    if(['import','voxel'].includes(r.type)){
      $('#voxelize').disabled=r.type==='voxel';
      $('#model-note').textContent=r.animations?.length?'This model carries embedded animation — it is rendered in its rest pose here.':'No embedded animation in this model.';
    }
  }
  function refreshJointUI(){
    const c=selected?.character;if(!c)return;const p=c.displayPose,id=$('#joint-select').value||'head';
    for(let i=0;i<3;i++){const ax='xyz'[i],v=p[id]?.[i]||0;$('#joint-'+ax).value=v;$('#joint-'+ax+'-value').textContent=Math.round(v)+'°';}
    $('#body-height').value=p.offset||0;$('#body-height-value').textContent=(p.offset||0).toFixed(2);
  }
  let libraryToken=0,thumbnailQueue=[],thumbnailTimer=0;
  function queueThumbnail(image,kind,id,token){thumbnailQueue.push({image,kind,id,token});if(!thumbnailTimer)thumbnailTimer=setTimeout(runThumbnail,30);}
  function runThumbnail(){
    thumbnailTimer=0;
    let job;while(thumbnailQueue.length){const next=thumbnailQueue.shift();if(next.image.isConnected&&next.token===libraryToken){job=next;break;}}
    if(job){try{job.image.src=renderAssetThumbnail(job.kind,job.id);job.image.className='model-thumb';}catch{}}
    if(thumbnailQueue.length)thumbnailTimer=setTimeout(runThumbnail,18);
  }
  function showTextureAsset(key){
    const meta=catalog.textureMeta[key];if(!meta)return;$('#asset-detail-name').textContent=meta.name;$('#asset-detail-image').src=textureURL(key);$('#asset-detail-download').dataset.texture=key;
    $('#asset-detail-note').textContent=meta.width+' × '+meta.height+' pixels · '+(meta.kind==='original-pack'?'Unchanged PNG from the official public default pack.':meta.kind==='live-png'?'Newer public game texture, retrieved from the BloxdHub live asset mirror.':meta.kind==='palette-tint'?'Derived from '+meta.base+' using the game’s '+meta.color+' equipment tint.':'Image extracted from source model '+meta.model+'.')+' This view is a texture file, not a promise that every atlas is a placeable block.';$('#asset-dialog').showModal();
  }
  function fxRows(){
    const rows=Object.entries(PARTICLE_TYPES).map(([id,p])=>({id,name:p.label,kind:'particle',group:'Particles',available:true}));
    rows.push({id:'import-png',name:'Import image (PNG)',kind:'png-import',group:'Images',available:true});
    for(const a of imageAssets)rows.push({id:a.id,name:a.name,kind:'image-asset',group:'Images',available:true,meta:a});
    return rows;
  }
  function refreshParticleTexOptions(){
    const sel=$('#particle-tex');if(!sel)return;
    const cur=selected?.type==='particles'&&selected.options?.ptex?selected.options.ptex:particleTexDefault;
    sel.replaceChildren();
    const none=document.createElement('option');none.value='';none.textContent='Soft dot (default)';sel.append(none);
    for(const a of imageAssets){const o=document.createElement('option');o.value=a.id;o.textContent=a.name;sel.append(o);}
    sel.value=imageAssets.some(a=>a.id===cur)?cur:'';
  }
  function refreshLibrary(){
    const token=++libraryToken,isBlocks=state.category==='blocks',isItems=state.category==='tools',isModels=state.category==='models',isTextures=state.category==='textures',isBob=state.category==='characters',isBuilds=state.category==='builds',isFx=state.category==='fx';
    $$('[data-library]').forEach(b=>b.classList.toggle('active',b.dataset.library===state.category));$('#block-edit-actions').hidden=!isBlocks;if(isBlocks)syncBlockTexUI();$('#tool-edit-actions').hidden=!(isItems||isModels);$('#fx-actions').hidden=!isFx;if(isFx)refreshParticleTexOptions();$('#terrain-panel').hidden=!(isBlocks&&state.mode==='terrain');
    $('#asset-action-note').textContent=isBlocks?'Place / Remove to build. Select + Rotate to turn a block.':isItems||isModels?(state.toolAction==='place'?'Place a separate, rotatable asset. A ghost preview follows your cursor — click to set it down, Esc cancels. Models are static source geometry.':'Select a player, then choose an asset to hold. Adjust its grip in Held item.') :isBuilds?'Whole builds from the open map-editor pack. Click one, then click the world — a ghost shows where it lands. Esc cancels.':isTextures?'All PNG files, embedded model images and labeled palette variants. Click to inspect / download.':'The built-in, editable classic Bob recreation.';
    $('#place-tools').classList.toggle('active',state.toolAction==='place');$('#equip-tools').classList.toggle('active',state.toolAction==='equip');
    $('#catalog-summary').textContent=isBuilds?prefabAssets.length.toLocaleString()+' prefab builds · houses, trees, rocks & stands':catalog.counts.liveBlockRoots.toLocaleString()+' base blocks · '+catalog.counts.liveItemEntries.toLocaleString()+' item entries';
    const query=$('#asset-search').value.trim().toLowerCase(),words=query.split(/\s+/).filter(Boolean),host=$('#asset-grid');host.replaceChildren();host.classList.toggle('characters',isBob);
    let rows=isBlocks?catalog.blockOrder.map(id=>({id,...blockDefs[id],name:blockDefs[id].label,kind:'block'})):isItems?catalog.itemOrder.map(id=>({id,...itemDefs[id]})):isModels?catalog.sourceModels.map(r=>({...r,id:r.asset,name:r.name,kind:'model'})):isBuilds?prefabAssets.map(a=>({id:a.n,name:prefabLabel(a),kind:'build',group:a.t[0].toUpperCase()+a.t.slice(1),available:true,meta:a})):isTextures?Object.entries(catalog.textureMeta).map(([id,m])=>({id,name:m.name,kind:'texture',group:({'original-pack':'Original pack PNGs','live-png':'Live additions','model-image':'Model images','palette-tint':'Equipment color variants'})[m.kind],available:true,meta:m})):isFx?fxRows():[{id:'bob',name:'Bob',kind:'character',group:'Poseable',available:true}];
    const groupSelect=$('#catalog-group'),groups=[...new Set(rows.map(r=>r.group).filter(Boolean))].sort();groupSelect.replaceChildren();const all=document.createElement('option');all.value='';all.textContent='All groups';groupSelect.append(all);for(const g of groups){const o=document.createElement('option');o.value=g;o.textContent=g;groupSelect.append(o);}groupSelect.value=groups.includes(state.libraryGroup)?state.libraryGroup:'';state.libraryGroup=groupSelect.value;
    $('.catalog-filters').hidden=isBob;$('.catalog-filters label').hidden=isTextures||isModels||isBuilds||isFx;$('#catalog-advanced').checked=state.libraryAdvanced;
    rows=rows.filter(r=>(!state.libraryGroup||r.group===state.libraryGroup)&&((query||state.libraryAdvanced)||(!r.variant&&!r.internal))&&words.every(w=>(r.name+' '+r.id+' '+(r.group||'')).toLowerCase().includes(w)));
    const pageSize=48,pages=Math.max(1,Math.ceil(rows.length/pageSize));state.libraryPage=Math.max(0,Math.min(state.libraryPage,pages-1));const offset=state.libraryPage*pageSize,visible=rows.slice(offset,offset+pageSize);
    $('#catalog-count').textContent=rows.length?(offset+1)+'–'+(offset+visible.length)+' of '+rows.length.toLocaleString():'No matches';$('#catalog-page').textContent=(state.libraryPage+1)+' / '+pages;$('#catalog-prev').disabled=state.libraryPage===0;$('#catalog-next').disabled=state.libraryPage>=pages-1;$('.catalog-pages').hidden=isBob;
    for(const r of visible){
      const button=document.createElement('button');button.className='asset-card'+(!r.available?' unavailable':'');button.title=r.name;button.dataset.asset=r.id;
      const image=document.createElement('img');image.alt='';image.loading='lazy';image.src=isBlocks?blockIcon(r.id):isBuilds?prefabIcon(r.meta.t):isTextures?textureURL(r.id):isBob?skinThumb:isFx?(r.kind==='image-asset'?r.meta.url:fxIcon(r.kind==='png-import'?'png':r.id)):toolIcon(isModels?r.asset:r.id)||fallbackIcon();if(isBlocks&&!r.model&&r.shape==='cube')image.className='block-thumb';button.append(image);
      const label=document.createElement('span');label.textContent=r.name;button.append(label);const tag=document.createElement('i');tag.className='asset-tag';tag.textContent=!r.available?'No published visual':isBuilds?r.meta.b.toLocaleString()+' blocks':r.variant?'State variant':isModels?'Source model':r.kind==='block-item'?'Held block':r.kind==='texture'?(r.meta.kind==='original-pack'?'Original PNG':r.group):r.kind==='particle'?'Emitter':r.kind==='png-import'?'PNG · JPG · WebP':r.kind==='image-asset'?'3D panel':isBlocks&&r.shape!=='cube'?r.shape.replace('|rotatable',''):'';button.append(tag);
      if(!r.available){button.disabled=true;button.title=r.name+' — listed in the catalog, but no published graphic was found.';}
      else button.onclick=()=>{
        if(isBlocks){state.block=r.id;setMode('build');touchClosePanels();refreshLibrary();}
        else if(isTextures)showTextureAsset(r.id);
        else if(isBob){const n=objects.filter(o=>o.character).length+1;added(addBob(spawnPosition(),'Bob '+String(n).padStart(2,'0')));touchClosePanels();}
        else if(isBuilds){try{startSchemGhost(prefabLabel(r.meta),prefabCells(r.meta));}catch(err){toast('Could not read '+r.meta.n+': '+err.message);}}
        else if(isFx){
          if(r.kind==='particle'){
            const count=objects.filter(o=>o.type==='particles'&&o.options?.ptype===r.id).length+1;
            const rec=addProp('particles',spawnPosition(),{ptype:r.id,name:r.name+' '+count});
            if(particleTexDefault){rec.options={...rec.options,ptex:particleTexDefault};imageAssetTexture(particleTexDefault).then(tex=>{if(tex&&rec.emitter)setEmitterTexture(rec.emitter,tex);}).catch(()=>{});}
            added(rec);touchClosePanels();
          }
          else if(r.kind==='png-import')$('#image-file').click();
          else if(r.kind==='image-asset')placeImageAsset(r.meta);
          return;
        }
        else{const asset=isModels?r.asset:r.id;if(state.toolAction==='equip'){if(!selected?.character){toast('Select a player first, then choose an item.');return;}equipTool(selected,asset);setScope('held');setMode('rotate');touchClosePanels();showInspector('object');}else startPropGhost(asset);}
      };
      if(isBlocks&&state.mode==='build'&&r.id===state.block)button.classList.add('active');
      if(isBob){button.classList.add('character-card');const note=document.createElement('small');note.textContent='Classic skin recreation · 10-joint rig';button.append(note);}
      host.append(button);
      if(r.available&&(isModels||isBlocks&&(r.model||r.shape!=='cube')||isItems&&!itemDefs[r.id]?.sprite))queueThumbnail(image,isBlocks?'block':'item',isModels?r.asset:r.id,token);
    }
    $('#asset-empty').hidden=rows.length>0;
  }
  function refreshAll(){historyUI();refreshOutliner();refreshInspector();refreshLibrary();}
  function focusObject(r){
    if(!r)return;const box=new THREE.Box3().setFromObject(r.root),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
    const d=Math.max(3,Math.max(size.x,size.y,size.z)*2.2);camera.position.copy(center).add(new THREE.Vector3(d*.55,d*.35,d));orbit.target.copy(center);camera.fov=45;camera.updateProjectionMatrix();orbit.update();syncFov();
  }
  function frameScene(){camera.position.set(15,12,19);orbit.target.set(0,1.5,0);camera.fov=45;camera.updateProjectionMatrix();orbit.update();syncFov();}
  function syncFov(){$('#camera-fov').value=camera.fov;$('#camera-fov-value').textContent=Math.round(camera.fov)+'°';}
  function cameraView(name){
    if(name==='wide'){frameScene();return;}if(name==='close'){focusObject(selected||bob);return;}
    const target=selected?new THREE.Box3().setFromObject(selected.root).getCenter(new THREE.Vector3()):new THREE.Vector3(0,2,0);
    const offsets={front:[0,2,12],top:[.001,18,.001],side:[14,2,0]};camera.position.copy(target).add(new THREE.Vector3(...offsets[name]));orbit.target.copy(target);orbit.update();
  }
  let gizmoBefore=null;
  gizmo.addEventListener('dragging-changed',e=>{
    orbit.enabled=!e.value;if(e.value&&selected){finishInputEdit();prepEdit();gizmoBefore=actorSnapshot(selected);orbit.enabled=false;}
    else if(selected&&gizmoBefore){recordActorChange(selected,gizmoBefore,'transform '+selected.name);gizmoBefore=null;refreshInspector();}
  });
  gizmo.addEventListener('objectChange',()=>{if(selected){syncTargetToActor();refreshInspector();}});

  // Pointer picking uses the viewport rectangle, never the full window.
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
  const hover=new THREE.Mesh(new THREE.BoxGeometry(1.005,1.005,1.005),new THREE.MeshBasicMaterial({color:0xd6f29e,wireframe:true,transparent:true,opacity:.8,depthWrite:false}));hover.visible=false;helpers.add(hover);
  // Ghost placement preview (ported from the Bloxd Map Editor asset placer and the VoxelForge
  // ghost system): a translucent copy of the schematic/asset follows the cursor, the wheel
  // adjusts height, R rotates builds, overlapping destinations tint the ghost red,
  // left-click commits, right-click/Esc cancels.
  let ghostState=null;
  // Terrain brush ring (VoxelForge-style sculpting): drag stamps the brush along the surface.
  const brushRing=new THREE.Mesh(new THREE.RingGeometry(.97,1.05,64),new THREE.MeshBasicMaterial({color:0xd6f29e,transparent:true,opacity:.8,depthWrite:false,side:THREE.DoubleSide}));
  brushRing.rotation.x=-Math.PI/2;brushRing.visible=false;helpers.add(brushRing);
  let terrainStroke=null,terrainLast=null,terrainRebuild=false;
  function queueTerrainRebuild(){if(terrainRebuild)return;terrainRebuild=true;requestAnimationFrame(()=>{terrainRebuild=false;world.rebuild();});}
  function terrainCenter(e){
    const hit=sceneHit(e);if(!hit)return null;
    const x=Math.floor(hit.point.x),z=Math.floor(hit.point.z);
    if(Math.abs(x)>400||Math.abs(z)>400)return null;
    const t=topAt(world,x,z,Math.ceil(world.heightAt(x,z)),64);
    return [x,t==null?Math.floor(hit.point.y):t,z];
  }
  function stampTerrain(c){
    const changed=applyBrush(world,c,{...terrainCfg,targetY:c[1]});
    if(terrainStroke)for(const [k,v] of changed)if(!terrainStroke.has(k))terrainStroke.set(k,v);
    if(changed.size)queueTerrainRebuild();
    return changed.size;
  }
  function endTerrainStroke(){
    const entries=terrainStroke?[...terrainStroke]:[];terrainStroke=null;terrainLast=null;
    if(!entries.length)return;
    world.rebuild();
    const tool=terrainCfg.tool;
    pushHistory('terrain '+tool,
      ()=>{for(const [k,[old]] of entries){const [x,y,z]=k.split(',').map(Number);world.set(x,y,z,old);}world.rebuild();},
      ()=>{for(const [k,[,nw]] of entries){const [x,y,z]=k.split(',').map(Number);world.set(x,y,z,nw);}world.rebuild();});
  }
  function aim(e){const r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);camera.updateMatrixWorld();ray.setFromCamera(pointer,camera);}
  function visibleMesh(o){if(!o.isMesh)return false;for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;}
  function recordForHit(hit){let obj=hit?.object;while(obj&&!obj.userData.studioId)obj=obj.parent;return objects.find(r=>r.id===obj?.userData.studioId)||null;}
  function sceneHit(e){aim(e);scene.updateMatrixWorld(true);return ray.intersectObjects([...world.meshes,...objectGroup.children,floor],true).find(h=>visibleMesh(h.object))||null;}
  function terrainHit(e){return sceneHit(e);}
  function cellFromHit(hit,dig=false){
    if(dig&&world.meshes.includes(hit.object)&&hit.instanceId!==undefined)return hit.object.userData.cells[hit.instanceId].slice();
    if(hit.object===floor)return[Math.floor(hit.point.x),-3,Math.floor(hit.point.z)];
    const normal=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
    if(hit.object.userData.waterCells){const p=hit.point.clone().addScaledVector(normal,-.5);return[Math.floor(p.x),Math.floor(p.y),Math.floor(p.z)];}
    const p=hit.point.clone().addScaledVector(normal,.025);return[Math.floor(p.x),Math.floor(p.y),Math.floor(p.z)];
  }
  function editableHit(hit,dig){if(!hit)return false;if(hit.object===floor)return !dig;if(world.meshes.includes(hit.object))return true;return recordForHit(hit)?.type==='block';}
  function editBlock(hit,dig){
    if(!editableHit(hit,dig))return false;
    const rec=recordForHit(hit);
    if(dig&&rec?.type==='block'){const mode=state.mode;detachRecord(rec);pushHistory('remove '+rec.name,()=>attachRecord(rec),()=>detachRecord(rec));setMode(mode);return true;}
    const p=cellFromHit(hit,dig);if(p.some(n=>Math.abs(n)>400)){toast('Keep the scene within 400 blocks of its center.');return false;}
    const old=world.get(...p),next=dig?null:state.block;if(old===next||(!old&&dig))return false;
    if(!dig&&objects.some(r=>r.type==='block'&&r.root.position.distanceTo(new THREE.Vector3(p[0]+.5,p[1]+.5,p[2]+.5))<.15)){toast('There is already an editable block in this cell.');return false;}
    world.set(...p,next);world.rebuild();
    pushHistory(dig?'erase block':'place '+blockDefs[next].label,()=>{world.set(...p,old||null);world.rebuild();},()=>{world.set(...p,next);world.rebuild();});return true;
  }
  function selectTerrainBlock(hit){
    if(!world.meshes.includes(hit.object))return null;
    let cell;
    if(hit.instanceId!==undefined)cell=hit.object.userData.cells[hit.instanceId].slice();
    else if(hit.object.userData.waterCells){const p=hit.point.clone().addScaledVector(hit.face.normal,-.5);cell=[Math.floor(p.x),Math.floor(p.y),Math.floor(p.z)];}
    else return null;
    const type=world.get(...cell);if(!type)return null;
    const r=addProp('block',new THREE.Vector3(cell[0]+.5,cell[1]+.5,cell[2]+.5),{block:type,terrainCell:cell});
    world.set(...cell,null);world.rebuild();selectObject(r);showInspector('object');
    pushHistory('make block editable',()=>{detachRecord(r);world.set(...cell,type);world.rebuild();},()=>{world.set(...cell,null);world.rebuild();attachRecord(r);});
    toast(type==='water'?'Water block selected — rotate or move it.':'Block selected — rotate or move it.');return r;
  }
  let pointerDown=null;
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    pointerDown={x:e.clientX,y:e.clientY,button:e.button,gizmo:!!gizmo.axis};
    if(state.mode==='terrain'&&!ghostState&&e.button===0){terrainStroke=new Map();terrainLast=null;const c=terrainCenter(e);if(c){terrainLast=c.join(',');stampTerrain(c);}}
  });
  canvas.addEventListener('pointermove',e=>{
    if(ghostState){hover.visible=false;brushRing.visible=false;updateGhost(e);return;}
    if(state.mode==='terrain'){
      hover.visible=false;
      const c=terrainCenter(e);
      if(!c){brushRing.visible=false;return;}
      brushRing.visible=true;brushRing.position.set(c[0]+.5,c[1]+1.03,c[2]+.5);brushRing.scale.setScalar(terrainCfg.radius+.5);
      if(terrainStroke){const k=c.join(',');if(k!==terrainLast){terrainLast=k;stampTerrain(c);}}
      return;
    }
    if(!['build','erase'].includes(state.mode)){hover.visible=false;brushRing.visible=false;return;}brushRing.visible=false;const hit=sceneHit(e),dig=state.mode==='erase'||e.buttons===2||e.shiftKey;hover.visible=editableHit(hit,dig);
    if(hover.visible){const rec=recordForHit(hit);hover.rotation.set(0,0,0);hover.scale.set(1,1,1);if(dig&&rec?.type==='block'){hover.position.copy(rec.root.position);hover.rotation.copy(rec.root.rotation);hover.scale.copy(rec.root.scale);}else{const p=cellFromHit(hit,dig);hover.position.set(p[0]+.5,p[1]+.5,p[2]+.5);}hover.material.color.set(dig?0xf5a179:0xd6f29e);}
  });
  canvas.addEventListener('pointerleave',()=>{hover.visible=false;brushRing.visible=false;if(terrainStroke)endTerrainStroke();});
  canvas.addEventListener('wheel',e=>{if(!ghostState)return;e.preventDefault();ghostState.yOffset+=(e.deltaY<0?1:-1);applyGhostOffset();},{passive:false});
  canvas.addEventListener('pointerup',e=>{
    if(state.mode==='terrain'&&!ghostState){if(terrainStroke)endTerrainStroke();pointerDown=null;return;}
    const down=pointerDown;pointerDown=null;if(!down||Math.hypot(down.x-e.clientX,down.y-e.clientY)>5||down.gizmo)return;
    if(ghostState){if(down.button===0){updateGhost(e);commitGhost();}else{cancelGhost();toast('Placement canceled.');}return;}
    if(['build','erase'].includes(state.mode)){editBlock(sceneHit(e),state.mode==='erase'||down.button===2||e.shiftKey);return;}
    if(down.button!==0)return;const hit=sceneHit(e);if(!hit||hit.object===floor){selectObject(null);return;}
    if(world.meshes.includes(hit.object)){selectTerrainBlock(hit);return;}
    const rec=recordForHit(hit);if(rec){
      let scope='root',part=state.joint;if(rec.character){if(hit.object.userData.item||hit.object.userData.toolTexture)scope='held';else if(hit.object.userData.part||hit.object.userData.joint){scope='part';part=hit.object.userData.part||hit.object.userData.joint;}}
      selectObject(rec,scope,part);showInspector('object');if(scope!=='root')setMode('rotate');
    }
  });
  canvas.addEventListener('dblclick',()=>focusObject(selected));

  // Inspector wiring.
  for(const[id,label]of Object.entries(JOINTS)){const o=document.createElement('option');o.value=id;o.textContent=label;$('#joint-select').append(o);}$('#joint-select').value='head';
  const none=document.createElement('option');none.value='none';none.textContent='Empty hand';$('#held-tool').append(none);
  const itemGroups=new Map();for(const name of toolNames){const group=itemDefs[name]?.group||'Other';if(!itemGroups.has(group)){const g=document.createElement('optgroup');g.label=group;itemGroups.set(group,g);$('#held-tool').append(g);}const o=document.createElement('option');o.value=name;o.textContent=name;itemGroups.get(group).append(o);}
  for(const slot of ARMOR_SLOTS){const sel=$('#armor-'+slot);const no=document.createElement('option');no.value='';no.textContent='None';sel.append(no);for(const[id,set]of Object.entries(ARMOR_SETS)){const o=document.createElement('option');o.value=id;o.textContent=set.label;sel.append(o);}}
  function bindActorInput(el,apply,label){let before=null,owner=null;el.dataset.actorInput='true';
    el.addEventListener('focus',()=>{if(selected){owner=selected;before=actorSnapshot(owner);}});
    el.addEventListener('pointerdown',()=>{if(selected){owner=selected;before=actorSnapshot(owner);}});
    el.addEventListener('input',()=>{if(!selected)return;if(!before){owner=selected;before=actorSnapshot(owner);}prepEdit();apply(selected,parseFloat(el.value)||0);});
    el.addEventListener('change',()=>{if(owner&&before)recordActorChange(owner,before,label);before=null;owner=null;});
  }
  for(let i=0;i<3;i++){
    const ax='xyz'[i];
    bindActorInput($('#obj-'+ax),(r,v)=>{selectedTarget().position.setComponent(i,clamp(v,-100,100));syncTargetToActor();},'move selection');
    bindActorInput($('#rot-'+ax),(r,v)=>{selectedTarget().rotation[ax]=deg(clamp(v,-36000,36000));syncTargetToActor();refreshJointUI();},'rotate selection');
    bindActorInput($('#joint-'+ax),(r,v)=>{if(!r.character)return;const id=$('#joint-select').value;r.character.pose[id][i]=v;r.character.preset='custom';applyPose(r.character,r.character.pose);if(state.scope!=='part'||state.joint!==id)setScope('part',id);setMode('rotate');$('#joint-'+ax+'-value').textContent=v+'°';$('#rot-'+ax).value=v;},'pose joint');
  }
  bindActorInput($('#obj-scale'),(r,v)=>{selectedTarget().scale.setScalar(clamp(v,.05,20));syncTargetToActor();},'scale selection');
  bindActorInput($('#body-height'),(r,v)=>{if(r.character){r.character.pose.offset=v;applyPose(r.character,r.character.pose);$('#body-height-value').textContent=v.toFixed(2);}},'body lift');
  $('#joint-select').onchange=e=>{setScope('part',e.target.value);setMode('rotate');};
  $('#whole-player').onclick=()=>{setScope('root');setMode('rotate');};$('#pose-part').onclick=()=>{setScope('part',$('#joint-select').value);setMode('rotate');};
  $('#scope-held').onclick=$('#select-held-tool').onclick=()=>{setScope('held');setMode('rotate');};
  $('#rotate-selected').onclick=()=>setMode('rotate');
  $('#snap-rotation').onchange=e=>gizmo.setRotationSnap(e.target.checked?deg(15):null);
  $$('[data-turn]').forEach(b=>b.onclick=()=>{const r=selected;if(!r)return;const before=actorSnapshot(r);prepEdit();selectedTarget().rotation[b.dataset.turn]+=Math.PI/2;syncTargetToActor();recordActorChange(r,before,'quarter turn');refreshInspector();setMode('rotate');});
  $('#place-blocks').onclick=()=>{setMode('build');touchClosePanels();refreshLibrary();};$('#erase-blocks').onclick=()=>{setMode('erase');touchClosePanels();refreshLibrary();};
  $('#terrain-toggle').onclick=()=>{state.category='blocks';setMode(state.mode==='terrain'?'build':'terrain');touchClosePanels();refreshLibrary();};
  for(const t of BRUSH_TOOLS){const o=document.createElement('option');o.value=t;o.textContent=BRUSH_LABELS[t];$('#terrain-tool').append(o);}
  $('#terrain-tool').onchange=e=>terrainCfg.tool=e.target.value;
  $('#terrain-biome').onchange=e=>terrainCfg.biome=e.target.value;
  $('#terrain-radius').oninput=e=>{terrainCfg.radius=+e.target.value;$('#terrain-radius-value').textContent=e.target.value;};
  $('#terrain-strength').oninput=e=>{terrainCfg.strength=+e.target.value;$('#terrain-strength-value').textContent=e.target.value;};
  $('#terrain-falloff').onchange=e=>terrainCfg.falloff=e.target.value;
  // ── Procedural worlds: one click rebuilds the terrain from a seeded noise pass. ──
  $('#gen-dice').onclick=()=>{$('#gen-seed').value=Math.random().toString(36).slice(2,10);};
  $('#terrain-generate').onclick=()=>{
    const btn=$('#terrain-generate');if(btn.disabled)return;btn.disabled=true;
    // Let the button paint its pressed state before the heavy generation starts.
    setTimeout(()=>{
      const run=()=>{
      try{
        const seed=$('#gen-seed').value.trim()||'arena',size=+$('#gen-size').value||128,style=$('#gen-style').value;
        const params={seed,size,style,biome:$('#terrain-biome').value,biome2:$('#gen-biome2').value||null,trees:$('#gen-trees').checked,vines:$('#gen-vines').checked};
        const gen=generateTerrain(params);
        if(!gen.map.size){toast('That combination produced an empty world — try another seed.');return;}
        const oldBlocks=[...world.map],oldSize=world.size,oldSeed=world.seed;
        const movers=objects.map(r=>({r,oldY:r.root.position.y,dy:r.root.position.y-world.heightAt(r.root.position.x,r.root.position.z),newY:0}));
        world.map=gen.map;
        world.size=size;world.seed=seed;
        world.rebuild();
        for(const m of movers){m.newY=clamp(world.heightAt(m.r.root.position.x,m.r.root.position.z)+(Math.abs(m.dy)>6?0:m.dy),-24,60);m.r.root.position.y=m.newY;}
        // Fly the camera back so the whole new landscape fits the frame; giant
        // worlds pull further out with a wider lens.
        const big=size>=240,dist=Math.max(30,size*(big?.95:.45)),peak=gen.stats.peak;
        orbit.target.set(0,Math.max(2,peak*.25),0);
        camera.position.set(dist*.62,dist*.52,dist*.72);
        camera.fov=big?58:45;camera.updateProjectionMatrix();camera.lookAt(orbit.target);
        syncFov();
        // Redo regenerates from the same parameters (deterministic) instead of
        // snapshotting a second multi-hundred-thousand-block map.
        pushHistory('generate '+style+' world',
          ()=>{world.map=new Map(oldBlocks);world.size=oldSize;world.seed=oldSeed;world.rebuild();for(const m of movers)m.r.root.position.y=m.oldY;},
          ()=>{const g=generateTerrain(params);world.map=g.map;world.size=size;world.seed=seed;world.rebuild();for(const m of movers)m.r.root.position.y=m.newY;});
        toast('World generated · '+gen.stats.cells.toLocaleString()+' blocks · peak '+peak+(gen.stats.biome.includes('+')?' · blended biomes: '+gen.stats.biome:'')+' · '+gen.stats.trees+' trees · '+gen.stats.vines+' vines. One Undo brings the old terrain back.');
      }catch(err){toast('Generation failed: '+err.message);}
      finally{btn.disabled=false;}
      };
      // Giant worlds announce themselves first, then run a frame later so the
      // busy toast actually paints before the main thread is busy carving.
      if((+$('#gen-size').value||128)>=240){toast('Carving a '+$('#gen-size').value+'×'+$('#gen-size').value+' world — this can take a few seconds…');setTimeout(run,60);}
      else run();
    },30);
  };
  // ── Custom block textures: swap the six face maps of a plain cube block for your own PNG. ──
  $('#block-texture').onclick=()=>{
    if(!blockTexEligible(state.block)){toast('Pick a plain cube block first — models, water and animated blocks keep their own art.');return;}
    $('#block-tex-file').click();
  };
  $('#block-tex-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    const id=state.block;
    if(!blockTexEligible(id)){toast('That block cannot take a custom texture.');return;}
    if(file.size>8*1024*1024){toast('Texture image is too large (8 MB limit).');return;}
    if(!/^image\//i.test(file.type||'')){toast('Pick a PNG, JPG or WebP image.');return;}
    try{
      const url=await readDataURL(file),oldUrl=customBlockTex.get(id)?.url||null;
      await applyBlockTexture(id,url);
      pushHistory('texture '+blockDefs[id].label,()=>{if(oldUrl)applyBlockTexture(id,oldUrl).catch(()=>{});else clearBlockTexture(id);},()=>applyBlockTexture(id,url).catch(()=>{}));
      toast(blockDefs[id].label+' now wears your texture — every placed copy updates instantly.');
    }catch(err){toast('Could not apply the texture: '+err.message);}
  };
  $('#block-texture-clear').onclick=()=>{
    const id=state.block,entry=customBlockTex.get(id);if(!entry)return;
    const url=entry.url;clearBlockTexture(id);
    pushHistory('reset '+blockDefs[id].label+' texture',()=>applyBlockTexture(id,url).catch(()=>{}),()=>clearBlockTexture(id));
  };
  $('#place-tools').onclick=()=>{state.toolAction='place';refreshLibrary();};$('#equip-tools').onclick=()=>{state.toolAction='equip';refreshLibrary();};
  function downloadTexture(key){const meta=catalog.textureMeta[key],url=textureURL(key);if(!url)return;const name=safeName(meta?.name||key);download(new Blob([decode64(url.split(',')[1])],{type:'image/png'}),name.endsWith('.png')?name:name+'.png');}
  $('#download-texture').onclick=()=>downloadTexture($('#download-texture').dataset.texture);$('#asset-detail-download').onclick=()=>downloadTexture($('#asset-detail-download').dataset.texture);
  $('#tool-shading').onchange=e=>{light.toolLit=e.target.checked;setToolLighting(light.toolLit,scene);};
  $('#object-name').onchange=()=>{if(!selected)return;const r=selected,old=r.name,name=$('#object-name').value.trim().slice(0,40)||r.name;r.name=r.root.name=name;pushHistory('rename object',()=>{r.name=r.root.name=old;},()=>{r.name=r.root.name=name;});refreshOutliner();};
  $$('[data-inspector]').forEach(b=>b.onclick=()=>showInspector(b.dataset.inspector));
  $$('[data-library]').forEach(b=>b.onclick=()=>{state.category=b.dataset.library;state.libraryPage=0;state.libraryGroup='';$('#asset-search').value='';refreshLibrary();});
  $('#asset-search').oninput=()=>{state.libraryPage=0;refreshLibrary();};$('#catalog-group').onchange=e=>{state.libraryGroup=e.target.value;state.libraryPage=0;refreshLibrary();};$('#catalog-advanced').onchange=e=>{state.libraryAdvanced=e.target.checked;state.libraryPage=0;refreshLibrary();};$('#catalog-prev').onclick=()=>{state.libraryPage--;refreshLibrary();$('.asset-scroll').scrollTop=0;};$('#catalog-next').onclick=()=>{state.libraryPage++;refreshLibrary();$('.asset-scroll').scrollTop=0;};
  $('#catalog-info').onclick=()=>{const box=$('#catalog-coverage');box.replaceChildren();for(const[label,count]of[['Original pack PNGs',catalog.counts.officialPng],['Base blocks (docs + live)',catalog.counts.liveBlockRoots],['Block / state entries',catalog.counts.blockStates],['Item names (docs + live)',catalog.counts.liveItemEntries],['Source model choices',catalog.counts.modelChoices],['PNG images incl. model/tints',catalog.counts.texturesTotal]]){const d=document.createElement('div'),b=document.createElement('b'),span=document.createElement('span');b.textContent=count.toLocaleString();span.textContent=label;d.append(b,span);box.append(d);}$('#catalog-missing').textContent=[...catalog.unavailableItems,...catalog.unavailableBlocks].join('\n');$('#catalog-dialog').showModal();};
  $$('[data-mode]').forEach(b=>b.onclick=()=>{setMode(b.dataset.mode);refreshLibrary();});
  $$('[data-pose]').forEach(b=>b.onclick=()=>{
    const r=selected;if(!r?.character)return;const before=actorSnapshot(r);prepEdit();r.character.preset=b.dataset.pose;r.character.pose=presetPose(b.dataset.pose);applyPose(r.character,r.character.pose);recordActorChange(r,before,'pose preset');refreshInspector();
  });
  $('#reset-pose').onclick=()=>{const r=selected;if(!r?.character)return;const before=actorSnapshot(r);prepEdit();r.character.preset='idle';r.character.pose=neutralPose();applyPose(r.character,r.character.pose);recordActorChange(r,before,'reset pose');refreshInspector();};
  $('#show-joints').onchange=e=>{if(selected?.character)selected.character.markers.visible=e.target.checked;};
  $('#held-tool').onchange=e=>equipTool(selected,e.target.value);
  // Armor: each slot dresses the character independently; plates ride the pose joints.
  function wearSlot(slot,set){
    const r=selected;if(!r?.character)return;const c=r.character,old=armorSpec(c.armor),next={...old,[slot]:set||null};
    prepEdit(r);
    const apply=spec=>{wearArmor(c,spec);if(selected===r)refreshInspector();};
    apply(next);
    pushHistory(set?'equip '+ARMOR_SETS[set].label.toLowerCase()+' '+slot:'remove '+slot,()=>apply(old),()=>apply(next));
  }
  for(const slot of ARMOR_SLOTS)$('#armor-'+slot).onchange=e=>wearSlot(slot,e.target.value);
  function deleteObject(){const r=selected;if(!r)return;if(r.character&&state.scope==='held'){equipTool(r,'none');return;}if(r.character&&state.scope==='part'){toast('Choose Whole player to delete the character. Joints stay in the rig.');return;}detachRecord(r);pushHistory('delete '+r.name,()=>attachRecord(r),()=>detachRecord(r));}
  $('#delete-object').onclick=deleteObject;
  $('#drop-ground').onclick=()=>{const r=selected;if(!r||state.scope!=='root')return;const before=actorSnapshot(r);prepEdit();r.root.updateMatrixWorld(true);const minY=new THREE.Box3().setFromObject(r.root).min.y;r.root.position.y+=world.heightAt(r.root.position.x,r.root.position.z)-minY;recordActorChange(r,before,'ground object');refreshInspector();};
  async function duplicateSelected(){
    const r=selected;if(!r)return;finishInputEdit();const data=serializeRecord(r);data.name=r.name+' copy';data.transform.position[0]+=1.4;
    try{const copy=await recordFromData(data);added(copy);}catch(e){toast('Could not duplicate: '+e.message);}
  }
  $('#duplicate').onclick=duplicateSelected;
  $('#add-tree').onclick=()=>added(addProp('tree',spawnPosition()));$('#add-rock').onclick=()=>added(addProp('rock',spawnPosition()));$('#add-lamp').onclick=()=>added(addProp('lamp',spawnPosition()));
  $('#focus').onclick=()=>focusObject(selected);$('#frame-scene').onclick=frameScene;$('#view-select').onchange=e=>cameraView(e.target.value);
  $('#grid-toggle').onclick=()=>{grid.visible=!grid.visible;$('#grid-toggle').classList.toggle('active',grid.visible);};
  $('#undo').onclick=undo;$('#redo').onclick=redo;

  for(const[id,key]of [['sun-az','az'],['sun-el','el'],['sun-power','power'],['fill-power','fill']])$('#'+id).oninput=e=>{light[key]=+e.target.value;light.preset='custom';updateLight();syncLightUI();};
  for(const[id,key]of [['sun-color','color'],['sky-color','sky']])$('#'+id).oninput=e=>{light[key]=e.target.value;light.preset='custom';updateLight();syncLightUI();};
  // ── Skybox image: replace the flat sky color with any picture. ──
  $('#skybox-btn').onclick=()=>$('#skybox-file').click();
  $('#skybox-file').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    if(file.size>12*1024*1024){toast('Skybox image is too large (12 MB limit).');return;}
    if(!/^image\//i.test(file.type||'')){toast('Pick a PNG or JPG image for the sky.');return;}
    try{
      const url=await readDataURL(file),old=skyboxURL;
      await setSkybox(url);
      pushHistory('skybox image',()=>setSkybox(old).catch(()=>{}),()=>setSkybox(url).catch(()=>{}));
      toast('Skybox applied — 2:1 panoramas wrap the horizon seamlessly.');
    }catch(err){toast('Could not load that image: '+err.message);}
  };
  $('#skybox-clear').onclick=()=>{
    const old=skyboxURL;if(!old)return;setSkybox(null);
    pushHistory('clear skybox',()=>setSkybox(old).catch(()=>{}),()=>setSkybox(null));
    toast('Back to the flat sky color.');
  };
  for(const[id,key]of [['shadows','shadows'],['soft-shadow','soft'],['show-fog','fog']])$('#'+id).onchange=e=>{light[key]=e.target.checked;updateLight();};
  $('#sun-helper').onchange=e=>sunGuide.visible=e.target.checked;
  $$('[data-light]').forEach(b=>b.onclick=()=>{Object.assign(light,LIGHTS[b.dataset.light],{preset:b.dataset.light});updateLight();syncLightUI();});
  $('#sun-pad').onpointerdown=e=>{
    const pad=e.currentTarget;pad.setPointerCapture(e.pointerId);
    const move=ev=>{const r=pad.getBoundingClientRect();light.az=Math.round(clamp((ev.clientX-r.left)/r.width,0,1)*360-180);light.el=Math.round(90-clamp((ev.clientY-r.top)/r.height,0,1)*85);light.preset='custom';updateLight();syncLightUI();};
    move(e);const up=()=>{pad.removeEventListener('pointermove',move);pad.removeEventListener('pointerup',up);};pad.addEventListener('pointermove',move);pad.addEventListener('pointerup',up,{once:true});
  };
  $('#camera-fov').oninput=e=>{camera.fov=+e.target.value;camera.updateProjectionMatrix();syncFov();};
  $('#import-image-btn').onclick=()=>$('#image-file').click();
  $('#image-file').onchange=e=>{if(e.target.files.length)handleFiles(e.target.files);};
  $('#particle-tex').onchange=async e=>{
    const id=e.target.value;particleTexDefault=id;
    const r=selected;
    if(r?.type!=='particles'||!r.emitter)return;
    const before=clone(r.options||{});
    const tex=id?await imageAssetTexture(id):null;
    setEmitterTexture(r.emitter,tex);
    if(id)r.options={...(r.options||{}),ptex:id};else{const o={...(r.options||{})};delete o.ptex;r.options=o;}
    const after=clone(r.options||{});
    pushHistory('particle texture',()=>{r.options=clone(before);setEmitterTexture(r.emitter,imageAssets.find(a=>a.id===before.ptex)?.tex||null);},()=>{r.options=clone(after);setEmitterTexture(r.emitter,tex);});
    toast(id?'Particles now use your image as their sprite.':'Back to the default soft dot.');
  };
  function importSchematic(name,sch){
    const cx=Math.round(orbit.target.x),cz=Math.round(orbit.target.z);
    placeSchematic(name,sch,cx,Math.max(0,Math.ceil(world.heightAt(cx,cz))),cz);
  }
  function placeSchematic(name,sch,cx,baseY,cz){
    let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(const key of sch.cells.keys()){const [x,y,z]=key.split(',').map(Number);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxZ=Math.max(maxZ,z);minZ=Math.min(minZ,z);}
    const ox=cx-Math.round((minX+maxX)/2),oy=baseY-minY,oz=cz-Math.round((minZ+maxZ)/2);
    const old=new Map(),placed=new Map();
    for(const [key,type] of sch.cells){
      const [x,y,z]=key.split(',').map(Number),p=[x+ox,y+oy,z+oz];
      if(p.some(n=>Math.abs(n)>400))continue;
      const k=p.join(',');if(!old.has(k))old.set(k,world.get(...p)||null);
      placed.set(k,type);world.set(...p,type);
    }
    if(!placed.size){toast('Nothing from '+name+' could be placed here.');return;}
    world.rebuild();
    const undo=()=>{for(const [k,v] of old){const [x,y,z]=k.split(',').map(Number);world.set(x,y,z,v);}world.rebuild();};
    const redo=()=>{for(const [k,v] of placed){const [x,y,z]=k.split(',').map(Number);world.set(x,y,z,v);}world.rebuild();};
    pushHistory('import schematic '+name,undo,redo);
    toast('Imported '+placed.size.toLocaleString()+' blocks from '+name+(sch.unmapped.length?' · '+sch.unmapped.length+' unknown type(s) skipped':'')+'.');
  }
  // ── Ghost placement previews ──────────────────────────────────────────────
  function prefabLabel(a){return a.t[0].toUpperCase()+a.t.slice(1)+' '+a.n.slice(a.t.length);}
  function prefabIcon(t){
    const c={house:'#d3a06a',tree:'#5aa757',rock:'#9aa3b2',stand:'#d07a7a'}[t]||'#8fa07f';
    const shape=t==='house'?'<path d="M8 19 20 8l12 11v13H8z"/><rect x="17" y="22" width="6" height="10" fill="#1c2318"/>':t==='tree'?'<rect x="18" y="22" width="4" height="12"/><circle cx="20" cy="14" r="9"/>':t==='rock'?'<path d="M8 30 14 14l8-4 10 8-2 12z"/>':'<rect x="13" y="8" width="14" height="24" rx="5"/>';
    return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="7" fill="#1c2318"/><g fill="'+c+'">'+shape+'</g></svg>');
  }
  function setGhostStatus(text,collision){
    const chip=$('#ghost-status');chip.hidden=false;chip.classList.toggle('is-collision',!!collision);chip.textContent=text;
  }
  function cancelGhost(){
    if(!ghostState)return;
    ghostState.dispose();ghostState=null;canvas.style.cursor='';orbit.enableZoom=true;
    $('#ghost-status').hidden=true;
  }
  function buildSchemMesh(sch){
    let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(const key of sch.cells.keys()){const [x,y,z]=key.split(',').map(Number);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxZ=Math.max(maxZ,z);minZ=Math.min(minZ,z);}
    const midX=Math.round((minX+maxX)/2),midZ=Math.round((minZ+maxZ)/2);
    const geo=new THREE.BoxGeometry(1,1,1),mat=new THREE.MeshLambertMaterial({transparent:true,opacity:.45,depthWrite:false});
    const mesh=new THREE.InstancedMesh(geo,mat,sch.cells.size);
    const m=new THREE.Matrix4(),col=new THREE.Color();let i=0;
    for(const [key,type] of sch.cells){
      const [x,y,z]=key.split(',').map(Number);
      m.setPosition(x-midX+.5,y-minY+.5,z-midZ+.5);mesh.setMatrixAt(i,m);
      const c=blockDefs[type]?.color;col.setRGB(c?c[0]:.62,c?c[1]:.72,c?c[2]:.55);mesh.setColorAt(i,col);i++;
    }
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.instanceMatrix.needsUpdate=true;mesh.frustumCulled=false;
    return {mesh,geo,mat,mid:[midX,minY,midZ]};
  }
  function ghostSetMesh(g,built){
    if(g.built){g.group.remove(g.built.mesh);g.built.geo.dispose();g.built.mat.dispose();}
    g.built=built;g.mid=built?built.mid:null;
    if(built)g.group.add(built.mesh);
  }
  function startSchemGhost(name,sch){
    cancelGhost();touchClosePanels();
    const group=new THREE.Group();group.visible=false;helpers.add(group);
    const st={kind:'schem',name,sch,group,built:null,yOffset:0,rot:0,anchor:null,lastAnchor:null,collisions:0,
      dispose(){helpers.remove(group);if(st.built){group.remove(st.built.mesh);st.built.geo.dispose();st.built.mat.dispose();st.built=null;}}};
    ghostSetMesh(st,buildSchemMesh(sch));
    ghostState=st;
    canvas.style.cursor='copy';orbit.enableZoom=false;
    toast('Ghost ready for '+name+' — click the world to build it. Wheel = height, R = rotate, right-click or Esc cancels.');
  }
  function startPropGhost(asset){
    cancelGhost();touchClosePanels();
    let root;try{root=makeTool(asset,1.2);}catch(e){toast('Could not build a preview for '+asset+'.');return;}
    const clones=[];
    root.traverse(o=>{if(o.isMesh){
      const list=Array.isArray(o.material)?o.material:[o.material];
      const ghostMats=list.map(mm=>{const g=mm.clone();g.transparent=true;g.opacity=.45;g.depthWrite=false;clones.push(g);return g;});
      o.material=Array.isArray(o.material)?ghostMats:ghostMats[0];o.castShadow=false;o.receiveShadow=false;
    }});
    const group=new THREE.Group();group.add(root);group.visible=false;helpers.add(group);
    ghostState={kind:'prop',asset,group,built:null,yOffset:0,rot:0,anchor:null,lastAnchor:null,collisions:0,
      dispose(){helpers.remove(group);for(const g of clones)g.dispose();}};
    canvas.style.cursor='copy';orbit.enableZoom=false;
    toast('Ghost ready for '+asset+' — click the world to place it. Wheel = height, right-click or Esc cancels.');
  }
  function rotateGhost(){
    const g=ghostState;if(!g||g.kind!=='schem'||!g.built)return;
    let maxZ=-Infinity;
    for(const key of g.sch.cells.keys()){const z=+key.split(',')[2];if(z>maxZ)maxZ=z;}
    const next=new Map();
    for(const [key,type] of g.sch.cells){const p=key.split(',').map(Number);next.set((maxZ-p[2])+','+p[1]+','+p[0],type);}
    g.sch.cells=next;g.rot=(g.rot+90)%360;
    ghostSetMesh(g,buildSchemMesh(g.sch));
    if(g.anchor){g.group.position.set(g.anchor[0],g.anchor[1]+g.yOffset,g.anchor[2]);g.group.visible=true;}
    g.lastAnchor=null;updateGhostStatus();
    toast('Rotated to '+g.rot+'°');
  }
  function updateGhost(e){
    if(!ghostState)return;
    const hit=sceneHit(e);if(!hit)return;
    const g=ghostState;
    const ax=Math.round(hit.point.x),az=Math.round(hit.point.z);
    const ay=g.kind==='schem'?Math.max(0,Math.ceil(world.heightAt(ax,az))):world.heightAt(ax,az);
    if(!g.anchor||g.anchor[0]!==ax||g.anchor[1]!==ay||g.anchor[2]!==az){g.anchor=[ax,ay,az];g.lastAnchor=null;}
    applyGhostOffset();
  }
  function applyGhostOffset(){
    const g=ghostState;if(!g||!g.anchor)return;
    g.group.position.set(g.anchor[0],g.anchor[1]+g.yOffset,g.anchor[2]);g.group.visible=true;
    updateGhostStatus();
  }
  function updateGhostStatus(){
    const g=ghostState;if(!g||!g.anchor)return;
    const ax=g.anchor[0],az=g.anchor[2],y=g.anchor[1]+g.yOffset;
    let hits=0;
    if(g.kind==='schem'&&g.built){
      const sig=ax+','+y+','+az+','+g.rot;
      if(sig!==g.lastAnchor){
        g.lastAnchor=sig;
        for(const key of g.sch.cells.keys()){const p=key.split(',').map(Number);if(world.get(p[0]-g.mid[0]+ax,p[1]-g.mid[1]+y,p[2]-g.mid[2]+az))hits++;}
        g.collisions=hits;
        g.built.mat.color.setHex(hits?0xff9a85:0xffffff);
        g.built.mat.opacity=hits?.32:.45;
        g.built.mat.emissive.setHex(hits?0x5c0a05:0x000000);
      }else hits=g.collisions;
    }
    setGhostStatus(hits?hits.toLocaleString()+' destination blocks overlap — placing replaces them'
      :'Ready at '+ax+', '+y+', '+az+(g.yOffset?' · wheel offset '+g.yOffset:'')+' · click = place · wheel = height'+(g.kind==='schem'?' · R = rotate':'')+' · right-click or Esc = cancel',hits>0);
  }
  function commitGhost(){
    const g=ghostState;if(!g)return;
    let ax,ay,az;
    if(g.anchor){ax=g.anchor[0];ay=g.anchor[1]+g.yOffset;az=g.anchor[2];}
    else{ax=Math.round(orbit.target.x);az=Math.round(orbit.target.z);ay=Math.max(0,Math.ceil(world.heightAt(ax,az)))+g.yOffset;}
    if(g.kind==='schem'){const name=g.name,sch=g.sch;cancelGhost();placeSchematic(name,sch,ax,ay,az);}
    else{const asset=g.asset;cancelGhost();added(addProp('tool',new THREE.Vector3(ax,ay,az),{asset}));setMode('rotate');}
  }
  // ── FX: imported images as 3D panels + particle emitters with optional image sprites ──
  async function imageAssetTexture(id){
    const a=imageAssets.find(x=>x.id===id);if(!a)return null;
    if(!a.tex)a.tex=pixelTexture(await new THREE.TextureLoader().loadAsync(a.url));
    return a.tex;
  }
  async function importImageFile(f){
    if(f.size>8e6){toast(f.name+': please use an image under 8 MB.');return;}
    try{
      const url=await readDataURL(f),tex=pixelTexture(await new THREE.TextureLoader().loadAsync(url));
      const name=(f.name.replace(/\.[^.]+$/,'')||'Image').slice(0,40);
      const root=createImageObject(tex,name);
      const r=register(root,'image',name,{});
      root.position.copy(spawnPosition());
      imageAssets.push({id:r.id,name,url,tex});
      added(r);focusObject(r);refreshLibrary();
      toast(name+' is in the scene as a 3D panel — move it and find it again under the FX tab.');
    }catch(err){toast('Image import failed: '+err.message);}
  }
  async function placeImageAsset(a){
    try{
      const tex=await imageAssetTexture(a.id);
      const root=createImageObject(tex,a.name);
      const r=register(root,'image',a.name,{});
      root.position.copy(spawnPosition());
      added(r);focusObject(r);touchClosePanels();
    }catch(err){toast('Could not place the image: '+err.message);}
  }
  async function handleFiles(files){
    if(importBusy)return;importBusy=true;
    try{
      for(const f of [...files]){
        if(f.size>20*1024*1024){toast(f.name+': please use a file under 20 MB.');continue;}
        if(/^image\//i.test(f.type||'')||/\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name)){await importImageFile(f);continue;}
        const SCHEMATIC_EXT=/\.(json|schem(atic)?|vf|vfsh|bloxd|bloxdschem|bloxsd|bschem)$/i;
        const u8=new Uint8Array(await f.arrayBuffer());
        const magic=isBloxdschem(u8);
        if(magic||SCHEMATIC_EXT.test(f.name)||/^[{[]/.test(new TextDecoder().decode(u8.subarray(0,64)).trimStart())){
          const r=readSchematicFile(f.name,u8);
          if(r?.sch){startSchemGhost(f.name,r.sch);continue;}
          if(magic||SCHEMATIC_EXT.test(f.name)){toast(f.name+': '+(r?.error||'no usable block list found inside.'));continue;}
        }
        toast('Importing '+f.name+'…');
        try{
          const result=await parseModel(f.name,await f.arrayBuffer()),r=register(result.root,'import',result.root.name,{animations:result.animations});r.root.position.copy(spawnPosition());added(r);focusObject(r);
        }catch(e){toast('Import failed: '+e.message);}
      }
    }finally{importBusy=false;$('#file').value='';$('#image-file').value='';}
  }
  $('#import-btn').onclick=()=>$('#file').click();$('#file').onchange=e=>handleFiles(e.target.files);
  $('#import-schematic').onclick=()=>$('#schematic-file').click();
  $('#schematic-file').onchange=e=>{if(e.target.files.length)handleFiles(e.target.files);e.target.value='';};
  let dragDepth=0;
  addEventListener('dragenter',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();dragDepth++;$('#drop-overlay').hidden=false;}});
  addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files'))e.preventDefault();});
  addEventListener('dragleave',()=>{dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)$('#drop-overlay').hidden=true;});
  addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('#drop-overlay').hidden=true;if(e.dataTransfer?.files.length)handleFiles(e.dataTransfer.files);});
  $('#vox-res').oninput=e=>$('#vox-value').textContent=e.target.value;
  $('#voxelize').onclick=()=>{
    const r=selected;if(!r||r.type!=='import')return;toast('Converting model to voxels…');
    setTimeout(()=>{try{
      const root=voxelise(r.root,+$('#vox-res').value),rec=register(root,'voxel',r.name+' · voxels');detachRecord(r);selectObject(rec);
      pushHistory('voxelise model',()=>{detachRecord(rec);attachRecord(r);},()=>{detachRecord(r);attachRecord(rec);});toast('Converted to '+root.children[0].count.toLocaleString()+' cubes.');
    }catch(e){toast(e.message);}},50);
  };
  $('#load-skin').onclick=()=>$('#skin-file').click();
  $('#skin-file').onchange=async e=>{
    const file=e.target.files[0],r=selected;if(!file||!r?.character)return;
    try{if(file.size>4e6)throw new Error('Use a PNG under 4 MB.');const data=await readDataURL(file),texture=pixelTexture(await new THREE.TextureLoader().loadAsync(data));
      if(texture.image.width!==64||texture.image.height!==64)throw new Error('Use a standard 64 × 64 character skin PNG.');
      const before=r.character.material.map,oldData=r.character.skinData;
      r.character.material.map=texture;r.character.skinData=data;r.character.material.needsUpdate=true;
      pushHistory('load skin',()=>{r.character.material.map=before;r.character.skinData=oldData;r.character.material.needsUpdate=true;},()=>{r.character.material.map=texture;r.character.skinData=data;r.character.material.needsUpdate=true;});toast('Skin applied to '+r.name);
    }catch(err){toast(err.message);}e.target.value='';
  };
  $('#export-model').onclick=async()=>{
    const r=selected;if(!r)return;const oldMarkers=r.character?.markers.visible;
    try{
      if(r.character)r.character.markers.visible=false;r.root.updateMatrixWorld(true);
      const data=await new GLTFExporter().parseAsync(selectedTarget(),{binary:true,onlyVisible:true,animations:r.animations||[]});
      download(new Blob([data],{type:'model/gltf-binary'}),safeName(r.name)+'.glb');toast('GLB exported with named, editable parts.');
    }catch(e){toast('Could not export model: '+e.message);}finally{if(r.character)r.character.markers.visible=oldMarkers;}
  };

  function setSceneName(name){sceneName=String(name||'Maple clearing').slice(0,80);$('#project-scene-name').firstChild.nodeValue=sceneName;$('#scene-title').firstChild.nodeValue=sceneName;}

  // Self-contained project files. AI credentials are never part of this data.
  function serializeRecord(r){
    const data={name:r.name,type:r.type,transform:transformOf(r.root),options:r.options||{},rotationMode:r.rotationMode||'shortest'};
    if(r.character){const c=r.character;data.character={pose:copyPose(c.displayPose),tool:c.tool,held:heldOf(c),preset:c.preset,skin:c.skinData||null,armor:c.armor||null};}
    else if(r.type==='import'||r.type==='voxel'||r.type==='image')data.object=r.root.toJSON();
    return data;
  }
  function projectData(){return{format:'bloxd-studio',version:2,editorVersion:'4.0.0',sceneName,world:{blocks:[...world.map],size:world.size,seed:world.seed},objects:objects.map(serializeRecord),light:clone(light),camera:{view:{position:camera.position.toArray(),target:orbit.target.toArray(),fov:camera.fov}},images:imageAssets.map(a=>({id:a.id,name:a.name,url:a.url})),skybox:skyboxURL,customTextures:Object.fromEntries([...customBlockTex].map(([id,e])=>[id,e.url]))};}
  async function recordFromData(data){
    if(!data||!['character','tree','rock','lamp','tool','block','import','voxel','image','particles'].includes(data.type))throw new Error('Unknown object type.');
    const vec=v=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<1000);
    if(!data.transform||!vec(data.transform.position)||!vec(data.transform.rotation)||!vec(data.transform.scale))throw new Error('Invalid object transform.');
    let r;
    if(data.type==='character'){
      const cdata=data.character||{},c=createCharacter(String(data.name).slice(0,60));
      if(cdata.skin){if(!String(cdata.skin).startsWith('data:image/'))throw new Error('Only embedded skin images are supported.');c.material.map=pixelTexture(await new THREE.TextureLoader().loadAsync(cdata.skin));c.skinData=cdata.skin;}
      c.pose=copyPose(cdata.pose||neutralPose());c.preset=cdata.preset||'idle';applyPose(c,c.pose);equip(c,toolNames.includes(cdata.tool)?cdata.tool:'none');setHeld(c,cdata.held);wearArmor(c,cdata.armor);r=register(c.root,'character',String(data.name).slice(0,60),{character:c});
    }else if(data.type==='import'||data.type==='voxel'||data.type==='image'){
      for(const image of data.object?.images||[]){const urls=Array.isArray(image.url)?image.url:[image.url];if(urls.some(u=>typeof u==='string'&&!u.startsWith('data:')))throw new Error('Projects must embed their textures, not link to external files.');}
      const root=await new THREE.ObjectLoader().parseAsync(data.object);r=register(root,data.type,String(data.name).slice(0,60),{animations:root.animations||[]});
    }else{r=addProp(data.type,new THREE.Vector3(),data.options||{});r.name=r.root.name=String(data.name).slice(0,60);
      if(data.type==='particles'&&data.options?.ptex){r.options={...r.options,ptex:String(data.options.ptex).slice(0,40)};const tex=await imageAssetTexture(r.options.ptex);if(tex&&r.emitter)setEmitterTexture(r.emitter,tex);}}
    setTransform(r.root,data.transform);r.rotationMode=data.rotationMode==='spins'?'spins':'shortest';return r;
  }
  async function loadProject(data){
    finishInputEdit();
    if(data?.format!=='bloxd-studio'||![1,2].includes(data.version))throw new Error('This is not a Bloxd Studio project file.');
    if(!Array.isArray(data.world?.blocks)||data.world.blocks.length>1500000||!Array.isArray(data.objects)||data.objects.length>1000)throw new Error('Invalid or oversized scene.');
    for(const[k,type]of data.world.blocks){const xyz=String(k).split(',').map(Number);if(xyz.length!==3||xyz.some(n=>!Number.isInteger(n)||Math.abs(n)>260)||!blockDefs[resolveBlock(type)]?.available)throw new Error('Invalid or unavailable terrain data.');}
    imageAssets.length=0;
    for(const im of Array.isArray(data.images)?data.images.slice(0,60):[]){if(typeof im?.id==='string'&&typeof im?.url==='string'&&im.url.startsWith('data:image/')&&im.url.length<12e6)imageAssets.push({id:im.id.slice(0,40),name:String(im.name||'Image').slice(0,40),url:im.url,tex:null});}
    const oldObjects=objects.slice(),newObjects=[];
    try{for(const d of data.objects){const rec=await recordFromData(d);if(data.version===1&&d.type==='tool'){const matrix=rec.root.matrix.clone(),stand=addProp('block',new THREE.Vector3(0,.375,0).applyMatrix4(matrix),{block:'log',name:rec.name+' stand'});stand.root.rotation.copy(rec.root.rotation);stand.root.scale.copy(rec.root.scale).multiplyScalar(.75);newObjects.push(stand);rec.root.position.set(0,1.43,0).applyMatrix4(matrix);}newObjects.push(rec);}}
    catch(e){for(const r of objects.slice())if(!oldObjects.includes(r))detachRecord(r);throw e;}
    gizmo.detach();for(const r of oldObjects){objectGroup.remove(r.root);objects.splice(objects.indexOf(r),1);}
    world.map=new Map(data.world.blocks.map(([key,type])=>[key,resolveBlock(type)]));world.size=data.world.size||18;world.seed=data.world.seed||42;world.rebuild();
    for(const k of Object.keys(light))if(k in(data.light||{}))light[k]=data.light[k];updateLight();syncLightUI();
    // Restore custom visuals: clear this session's overrides, then re-apply the project's.
    for(const id of [...customBlockTex.keys()])clearBlockTexture(id);
    const ct=data.customTextures&&typeof data.customTextures==='object'?data.customTextures:{};
    for(const[id,url]of Object.entries(ct).slice(0,40)){const rid=resolveBlock(id);if(rid&&typeof url==='string'&&url.startsWith('data:image/')&&url.length<12e6&&blockTexEligible(rid))applyBlockTexture(rid,url).catch(()=>{});}
    if(typeof data.skybox==='string'&&data.skybox.startsWith('data:image/')&&data.skybox.length<18e6)setSkybox(data.skybox).catch(()=>setSkybox(null));else setSkybox(null);
    if(data.camera?.view)setCamera({position:new THREE.Vector3().fromArray(data.camera.view.position),target:new THREE.Vector3().fromArray(data.camera.view.target),fov:data.camera.view.fov});
    history.length=0;future.length=0;setSceneName(data.sceneName);selectObject(newObjects.find(r=>r.character)||newObjects[0]||null);refreshAll();syncFov();toast('Project opened. Everything stays in your browser.');
  }
  $('#save-project').onclick=()=>{try{download(new Blob([JSON.stringify(projectData())],{type:'application/json'}),safeName(sceneName)+'.bloxd.json');toast('Project saved. Open the JSON here to continue later.');}catch(e){toast('Could not save: '+e.message);}};
  $('#open-project').onclick=()=>$('#project-file').click();$('#project-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>40e6)throw new Error('Project is too large (40 MB limit).');await loadProject(JSON.parse(await file.text()));}catch(err){toast('Could not open project: '+err.message);}e.target.value='';};

  function cleanRender(){
    const visible=helpers.visible,markerStates=objects.filter(r=>r.character).map(r=>[r.character.markers,r.character.markers.visible]);
    helpers.visible=false;markerStates.forEach(([m])=>m.visible=false);renderer.render(scene,camera);helpers.visible=visible;markerStates.forEach(([m,v])=>m.visible=v);
  }
  // ── Export effects: every one optional, live in the preview, applied on ──
  // download only — the editor view never changes (the dialog is modal, so
  // temporary texture flips and the supersampled render scale stay hidden).
  const fx={blur:0,textures:false,edges:false,soften:false};
  let basePixelRatio=null,baseFrame=null,smoothedTextures=null;
  function setSceneTextureSmoothing(on){
    if(on){
      if(smoothedTextures)return;
      const pool=[...packTextures()];
      for(const e of customBlockTex.values())if(e.tex)pool.push(e.tex);
      for(const a of imageAssets)if(a.tex)pool.push(a.tex);
      const seen=new Set();smoothedTextures=[];
      for(const t of pool){if(!t||seen.has(t)||t.magFilter!==THREE.NearestFilter)continue;seen.add(t);t.magFilter=THREE.LinearFilter;t.needsUpdate=true;smoothedTextures.push(t);}
    }else if(smoothedTextures){
      for(const t of smoothedTextures){t.magFilter=THREE.NearestFilter;t.needsUpdate=true;}
      smoothedTextures=null;
    }
  }
  // Cleaner edges: while the dialog is open the scene renders at 2× and the
  // preview/export downsample it with high-quality smoothing (supersampling).
  function applyExportScale(){if(basePixelRatio)renderer.setPixelRatio(basePixelRatio*(fx.edges?2:1));}
  function captureStill(){
    try{
      cleanRender();
      const decorated=overlays.length||fx.blur>0||fx.soften||fx.edges;
      const frame=decorated?composeFrame():canvas;
      frame.toBlob(b=>{if(b){download(b,safeName(sceneName)+'.png');toast(decorated?'PNG frame saved with effects.':'PNG frame saved.');}},'image/png');
      $('#export-dialog').close();
    }catch(e){toast('Capture failed: '+e.message);}
  }
  // ── PNG export overlays: 2D text and PNG images placed on a live preview, ──
  // composited onto the full-resolution frame at download time. Positions are
  // fractions of the frame so the preview and the export always match.
  const overlays=[];let selectedOverlay=null,overlayDrag=null;
  const escOverlay=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Font stacks for text overlays — system fonts only, so the editor stays offline.
  const OVERLAY_FONTS=[
    ['Sans (default)','ui-sans-serif,system-ui,"Segoe UI",Tahoma,sans-serif'],
    ['Impact','Impact,"Arial Black",sans-serif'],
    ['Arial','Arial,Helvetica,sans-serif'],
    ['Verdana','Verdana,Geneva,sans-serif'],
    ['Trebuchet','"Trebuchet MS",sans-serif'],
    ['Georgia','Georgia,serif'],
    ['Times','"Times New Roman",Times,serif'],
    ['Courier','"Courier New",Courier,monospace'],
    ['Palatino','Palatino,"Palatino Linotype",serif'],
    ['Comic','"Comic Sans MS",cursive']
  ];
  const DEFAULT_OVERLAY_FONT=OVERLAY_FONTS[0][1];
  const overlayFont=(px,stack)=>`900 ${Math.round(px)}px ${stack||DEFAULT_OVERLAY_FONT}`;
  // Center, rotation (radians) and unrotated size of an overlay at frame size w×h.
  function overlayGeom(ov,ctx,w,h){
    const cx=ov.x*w,cy=ov.y*h,rot=(ov.rot||0)*Math.PI/180;
    let bw,bh;
    if(ov.type==='text'){
      ctx.save();ctx.font=overlayFont(ov.size*h,ov.font);
      const m=ctx.measureText(ov.text||' ');ctx.restore();
      bw=m.width+ov.size*h*.4;bh=ov.size*h*1.3;
    }else{
      bw=ov.w*w;bh=bw*((ov.img&&ov.img.naturalHeight/ov.img.naturalWidth)||.5);
    }
    return {cx,cy,rot,bw,bh};
  }
  function drawOverlays(ctx,w,h){
    for(const ov of overlays){
      const ready=ov.type==='text'||(ov.img&&ov.img.complete&&ov.img.naturalWidth);
      if(!ready)continue;
      const g=overlayGeom(ov,ctx,w,h);
      ctx.save();ctx.translate(g.cx,g.cy);ctx.rotate(g.rot);
      if(ov.type==='text'){
        const px=ov.size*h;
        ctx.font=overlayFont(px,ov.font);ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=px*.14;ctx.shadowOffsetY=px*.04;
        ctx.fillStyle=ov.color||'#ffffff';ctx.fillText(ov.text||'',0,0);
      }else{
        ctx.drawImage(ov.img,-g.bw/2,-g.bh/2,g.bw,g.bh);
      }
      ctx.restore();
    }
  }
  function refreshOverlayPreview(){
    const pc=$('#overlay-preview');if(!pc)return;
    cleanRender();
    const baseW=Math.max(1,baseFrame?baseFrame.w:canvas.width),baseH=Math.max(1,baseFrame?baseFrame.h:canvas.height);
    const cssW=Math.max(120,pc.clientWidth||pc.parentElement.clientWidth-12);
    const cssH=Math.max(40,Math.round(cssW*baseH/baseW));
    if(pc.width!==cssW||pc.height!==cssH){pc.width=cssW;pc.height=cssH;}
    const ctx=pc.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.clearRect(0,0,cssW,cssH);
    ctx.drawImage(canvas,0,0,cssW,cssH);
    // Background blur — proportional to the preview scale so it matches the export.
    const blurR=fx.blur*(cssW/baseW);
    if(blurR>.35){ctx.save();ctx.filter='blur('+blurR+'px)';ctx.drawImage(canvas,0,0,cssW,cssH);ctx.restore();}
    drawOverlays(ctx,cssW,cssH);
    if(fx.soften){
      const sR=Math.max(.45,cssW/1200);
      const tmp=document.createElement('canvas');tmp.width=cssW;tmp.height=cssH;
      tmp.getContext('2d').drawImage(pc,0,0);
      ctx.save();ctx.filter='blur('+sR+'px)';ctx.drawImage(tmp,0,0);ctx.restore();
    }
    if(selectedOverlay){
      const g=overlayGeom(selectedOverlay,ctx,cssW,cssH);
      ctx.save();ctx.translate(g.cx,g.cy);ctx.rotate(g.rot);
      ctx.strokeStyle='#a9d66b';ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(-g.bw/2,-g.bh/2,g.bw,g.bh);
      ctx.restore();
    }
  }
  function renderOverlayList(){
    const list=$('#overlay-list');if(!list)return;
    if(!overlays.length){list.innerHTML='<p class="overlay-empty">No overlays — the PNG exports exactly as shown above.</p>';return;}
    list.innerHTML=overlays.map((ov,i)=>{
      const sel=ov===selectedOverlay?' selected':'';
      if(ov.type==='text'){
        const curFont=ov.font||DEFAULT_OVERLAY_FONT;
        const fontOpts=OVERLAY_FONTS.map(([label,stack])=>`<option value="${escOverlay(stack)}"${curFont===stack?' selected':''}>${label}</option>`).join('');
        return `<div class="overlay-row${sel}" data-i="${i}"><span class="ov-label">TEXT</span><input type="text" class="ov-text" value="${escOverlay(ov.text)}" maxlength="120" placeholder="Your text"><select class="ov-font" title="Font">${fontOpts}</select><input type="range" class="ov-size" min="2" max="30" step="0.5" value="${(ov.size*100).toFixed(1)}" title="Size"><input type="color" class="ov-color" value="${ov.color}" title="Color"><input type="range" class="ov-rot" min="-180" max="180" step="1" value="${Math.round(ov.rot||0)}" title="Rotation"><button class="ov-del" title="Remove">✕</button></div>`;
      }
      return `<div class="overlay-row${sel}" data-i="${i}"><span class="ov-label">PNG</span><span class="ov-name" title="${escOverlay(ov.name||'image')}">${escOverlay(ov.name||'image')}</span><input type="range" class="ov-scale" min="5" max="150" step="1" value="${Math.round(ov.w*100)}" title="Width"><input type="range" class="ov-rot" min="-180" max="180" step="1" value="${Math.round(ov.rot||0)}" title="Rotation"><button class="ov-del" title="Remove">✕</button></div>`;
    }).join('');
  }
  function overlayChanged(rebuild){if(rebuild)renderOverlayList();refreshOverlayPreview();}
  $('#overlay-list').addEventListener('input',e=>{
    const row=e.target.closest('.overlay-row');if(!row)return;
    const ov=overlays[+row.dataset.i];if(!ov)return;
    if(e.target.classList.contains('ov-text'))ov.text=e.target.value;
    else if(e.target.classList.contains('ov-size'))ov.size=+e.target.value/100;
    else if(e.target.classList.contains('ov-color'))ov.color=e.target.value;
    else if(e.target.classList.contains('ov-scale'))ov.w=+e.target.value/100;
    else if(e.target.classList.contains('ov-rot'))ov.rot=+e.target.value;
    else if(e.target.classList.contains('ov-font'))ov.font=e.target.value;
    refreshOverlayPreview();
  });
  $('#overlay-list').addEventListener('click',e=>{
    const row=e.target.closest('.overlay-row');if(!row)return;
    const i=+row.dataset.i;
    if(e.target.classList.contains('ov-del')){overlays.splice(i,1);selectedOverlay=overlays[Math.min(i,overlays.length-1)]||null;overlayChanged(true);return;}
    selectedOverlay=overlays[i]||null;renderOverlayList();refreshOverlayPreview();
  });
  $('#add-overlay-text').onclick=()=>{
    const ov={type:'text',text:'Your text',x:.5,y:.78,size:.09,color:'#ffffff',rot:0,font:DEFAULT_OVERLAY_FONT};
    overlays.push(ov);selectedOverlay=ov;overlayChanged(true);
    const inp=$('#overlay-list .overlay-row.selected .ov-text');if(inp){inp.focus();inp.select();}
  };
  $('#add-overlay-image').onclick=()=>$('#overlay-image-file').click();
  $('#overlay-image-file').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const url=URL.createObjectURL(f),img=new Image();img.src=url;await img.decode();URL.revokeObjectURL(url);
      overlays.push({type:'image',img,name:f.name,x:.5,y:.5,w:.35,rot:0});
      selectedOverlay=overlays[overlays.length-1];overlayChanged(true);
    }catch(err){toast('Could not load that image: '+err.message);}
  };
  function overlayPoint(e){
    const p=$('#overlay-preview'),r=p.getBoundingClientRect();
    return {x:(e.clientX-r.left)*p.width/Math.max(1,r.width),y:(e.clientY-r.top)*p.height/Math.max(1,r.height)};
  }
  function hitOverlay(pt){
    const p=$('#overlay-preview'),ctx=p.getContext('2d');
    for(let i=overlays.length-1;i>=0;i--){
      const g=overlayGeom(overlays[i],ctx,p.width,p.height);
      // Transform the point into the overlay's rotated local space.
      const dx=pt.x-g.cx,dy=pt.y-g.cy,cos=Math.cos(g.rot),sin=Math.sin(g.rot);
      const lx=dx*cos+dy*sin,ly=-dx*sin+dy*cos;
      if(Math.abs(lx)<=g.bw/2&&Math.abs(ly)<=g.bh/2)return overlays[i];
    }
    return null;
  }
  $('#overlay-preview').addEventListener('pointerdown',e=>{
    const pt=overlayPoint(e);
    selectedOverlay=hitOverlay(pt);
    if(selectedOverlay){
      const p=$('#overlay-preview'),g=overlayGeom(selectedOverlay,p.getContext('2d'),p.width,p.height);
      overlayDrag={ov:selectedOverlay,dx:pt.x-g.cx,dy:pt.y-g.cy};
      e.target.setPointerCapture(e.pointerId);
    }
    renderOverlayList();refreshOverlayPreview();
  });
  $('#overlay-preview').addEventListener('pointermove',e=>{
    if(!overlayDrag)return;
    const pt=overlayPoint(e),p=$('#overlay-preview');
    overlayDrag.ov.x=Math.min(1.25,Math.max(-.25,(pt.x-overlayDrag.dx)/Math.max(1,p.width)));
    overlayDrag.ov.y=Math.min(1.25,Math.max(-.25,(pt.y-overlayDrag.dy)/Math.max(1,p.height)));
    refreshOverlayPreview();
  });
  const stopOverlayDrag=()=>{overlayDrag=null;};
  $('#overlay-preview').addEventListener('pointerup',stopOverlayDrag);
  $('#overlay-preview').addEventListener('pointercancel',stopOverlayDrag);
  function composeFrame(){
    const bw=Math.max(1,baseFrame?baseFrame.w:canvas.width),bh=Math.max(1,baseFrame?baseFrame.h:canvas.height);
    const out=document.createElement('canvas');out.width=bw;out.height=bh;
    const ctx=out.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(canvas,0,0,bw,bh);   // sharp base — a 2× scene downscales here
    if(fx.blur>0){ctx.save();ctx.filter='blur('+fx.blur+'px)';ctx.drawImage(canvas,0,0,bw,bh);ctx.restore();}
    drawOverlays(ctx,bw,bh);
    if(fx.soften){
      const sR=Math.max(.6,bw/1200);
      const tmp=document.createElement('canvas');tmp.width=bw;tmp.height=bh;
      tmp.getContext('2d').drawImage(out,0,0);
      ctx.save();ctx.filter='blur('+sR+'px)';ctx.drawImage(tmp,0,0);ctx.restore();
    }
    return out;
  }
  $('#effect-blur').oninput=e=>{fx.blur=+e.target.value||0;$('#effect-blur-value').textContent=fx.blur?fx.blur+' px':'off';refreshOverlayPreview();};
  $('#fx-textures').onchange=e=>{fx.textures=e.target.checked;setSceneTextureSmoothing(fx.textures);refreshOverlayPreview();};
  $('#fx-edges').onchange=e=>{fx.edges=e.target.checked;applyExportScale();refreshOverlayPreview();};
  $('#fx-soften').onchange=e=>{fx.soften=e.target.checked;refreshOverlayPreview();};
  $('#open-export').onclick=()=>{
    basePixelRatio=renderer.getPixelRatio();
    baseFrame={w:canvas.width,h:canvas.height};
    if(fx.textures)setSceneTextureSmoothing(true);
    applyExportScale();
    $('#export-dialog').showModal();
    overlayChanged(true);
  };
  // The editor always returns to its native resolution and crisp textures when
  // the dialog closes; effect settings themselves persist for the session.
  $('#export-dialog').addEventListener('close',()=>{
    if(basePixelRatio)renderer.setPixelRatio(basePixelRatio);
    setSceneTextureSmoothing(false);
  });
  $('#shot').onclick=captureStill;
  $('#help-btn').onclick=()=>$('#help-dialog').showModal();
  $$('.dialog-close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  $$('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  function toggleClean(){state.clean=!state.clean;document.body.classList.toggle('clean',state.clean);helpers.visible=!state.clean;for(const r of objects){const m=r.character?.markers;if(!m)continue;if(state.clean){m.userData.previousVisible=m.visible;m.visible=false;}else m.visible=!!m.userData.previousVisible;}resize();}
  $('#clean-view').onclick=toggleClean;$('#clean-return').onclick=toggleClean;
  addEventListener('keydown',e=>{
    if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)||document.activeElement.isContentEditable)return;
    if($$('dialog').some(d=>d.open))return;
    const k=e.key.toLowerCase();
    if(k==='escape'&&ghostState){cancelGhost();toast('Placement canceled.');return;}
    if(k==='r'&&ghostState){e.preventDefault();rotateGhost();return;}
    if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
    if((e.ctrlKey||e.metaKey)&&k==='d'){e.preventDefault();duplicateSelected();return;}
    if((e.ctrlKey||e.metaKey)&&k==='s'){e.preventDefault();$('#save-project').click();return;}
    if(k==='h')toggleClean();if(k==='f')focusObject(selected);if(k==='/'){e.preventDefault();document.body.classList.add('panel-library');syncDock();$('#asset-search').focus();}
    if(k==='b'){state.category='blocks';setMode('build');refreshLibrary();}if(k==='x'){state.category='blocks';setMode('erase');refreshLibrary();}
    if(k==='t'){state.category='blocks';setMode(state.mode==='terrain'?'build':'terrain');refreshLibrary();}
    if(k==='escape'&&(document.body.classList.contains('panel-library')||document.body.classList.contains('panel-inspector'))){closePanels();return;}
    if(k==='v'||k==='escape')setMode('select');if(k==='w')setMode('translate');if(k==='e')setMode('rotate');if(k==='r')setMode('scale');
    if(k==='delete'||k==='backspace'){e.preventDefault();deleteObject();}
  });

  function resize(){
    const width=viewport.clientWidth,height=viewport.clientHeight;if(!width||!height)return;
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
    $('#viewport-size').textContent=`${canvas.width} × ${canvas.height}`;
  }
  new ResizeObserver(resize).observe(viewport);addEventListener('resize',resize);resize();
  // Tiny asset thumbnail is sampled from our recreated skin, not the reference screenshot.
  {const c=document.createElement('canvas');c.width=c.height=8;c.getContext('2d').drawImage(textures.bob.image,8,8,8,8,0,0,8,8);skinThumb=c.toDataURL();}
  updateLight();syncLightUI();selectObject(bob);showInspector('object');refreshAll();syncFov();historyUI();
  const clock=new THREE.Clock();let timeSinceStart=0,waterClock=0;
  function animate(){
    requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.25);frames++;
    timeSinceStart+=dt;waterClock+=dt;setWaterTime(waterClock);updateAssetAnimations(timeSinceStart);
    for(const r of objects)if(r.emitter)r.emitter.update(timeSinceStart);
    if(orbit.enabled&&!gizmo.dragging)orbit.update();
    for(const r of objects)if(r.character?.markers.visible)applyPose(r.character,r.character.displayPose);
    if(selected){
      ring.visible=!!selected.character;ring.position.set(selected.root.position.x,world.heightAt(selected.root.position.x,selected.root.position.z)+.013,selected.root.position.z);ring.scale.setScalar(selected.root.scale.x);
      selectionBox.visible=!selected.character;if(selectionBox.visible)selectionBox.setFromObject(selected.root);
    }else{ring.visible=selectionBox.visible=false;}
    renderer.render(scene,camera);
  }
  animate();
  $('#loader').classList.add('gone');setTimeout(()=>$('#loader').remove(),500);
  // ── Dock: small round buttons open the studio menus as drawers ──
  function syncDock(){$$('.dock-btn[data-panel]').forEach(b=>{const on=document.body.classList.contains(PANEL_CLASS[b.dataset.panel]);b.classList.toggle('active',on&&(b.dataset.panel!=='inspector'||!b.dataset.tab||b.dataset.tab===state.inspector));});}
  function closePanels(){document.body.classList.remove('panel-library','panel-inspector');syncDock();}
  // In phone mode panels are full-screen: whenever the canvas is needed (painting,
  // sculpting, ghost placement), the panel steps away so the scene owns the screen.
  function touchClosePanels(){if(document.body.dataset.device==='touch')closePanels();}
  $$('.panel-close').forEach(b=>b.onclick=()=>{closePanels();resize();});
  $$('.dock-btn[data-panel]').forEach(b=>b.onclick=()=>{
    const cls=PANEL_CLASS[b.dataset.panel],was=document.body.classList.contains(cls);
    closePanels();
    if(!was){document.body.classList.add(cls);if(b.dataset.panel==='inspector')showInspector(b.dataset.tab||state.inspector);}
    syncDock();resize();
  });
  const projectMenu=$('#project-menu');
  $('#open-project-menu').onclick=e=>{e.stopPropagation();projectMenu.hidden=!projectMenu.hidden;};
  projectMenu.addEventListener('click',()=>{projectMenu.hidden=true;});
  addEventListener('pointerdown',e=>{if(!projectMenu.hidden&&!e.target.closest('#project-menu,#open-project-menu'))projectMenu.hidden=true;},true);
  // ── Device gate: adapt menus, sizes and gestures to computer or phone ──
  const deviceDialog=$('#device-dialog');
  function applyDevice(dev,remember){
    document.body.dataset.device=dev;
    try{if(remember)localStorage.setItem('studioDevice',dev);else localStorage.removeItem('studioDevice');}catch(e){}
    $('#device-switch').innerHTML=icon(dev==='touch'?'phone':'desktop');
    $('#viewport-hint').innerHTML=dev==='touch'?'One finger orbits <b>·</b> Pinch to zoom <b>·</b> Two fingers pan <b>·</b> Tap to select':'Drag to orbit <b>·</b> Scroll to zoom <b>·</b> Click to select';
  }
  function openDeviceDialog(){
    const coarse=matchMedia('(pointer:coarse)').matches;
    $('#choose-touch').classList.toggle('suggested',coarse);$('#choose-desktop').classList.toggle('suggested',!coarse);
    deviceDialog.showModal();
  }
  for(const [id,dev] of [['choose-desktop','desktop'],['choose-touch','touch']])$('#'+id).onclick=()=>{applyDevice(dev,$('#device-remember').checked);deviceDialog.close();toast(dev==='touch'?'Interface adapted to touch: big buttons and full-screen menus.':'Interface adapted to computer: shortcuts and compact menus.');};
  $('#device-switch').onclick=()=>openDeviceDialog();
  // Phone: keep the focused field in view above the virtual keyboard — the panel
  // owning the screen is the whole point, so the field must never hide behind it.
  document.addEventListener('focusin',e=>{
    if(document.body.dataset.device!=='touch')return;
    const t=e.target;if(!t.matches||!t.matches('input,select,textarea'))return;
    const fix=()=>{try{t.scrollIntoView({block:'center',behavior:'smooth'});}catch(err){}};
    setTimeout(fix,80);setTimeout(fix,400);
  });
  let savedDevice=null;try{savedDevice=localStorage.getItem('studioDevice');}catch(e){}
  if(savedDevice)applyDevice(savedDevice,false);else openDeviceDialog();
  // Public debug API.
  window.STUDIO={THREE,scene,camera,renderer,orbit,gizmo,world,objects,light,state,blockDefs,toolNames,
    get selected(){return selected;},get frames(){return frames;},get ready(){return frames>2;},catalog,itemDefs,getBlockPrototype,
    select:selectObject,setMode,setScope,selectedTarget,selectTerrainBlock,addProp,sceneHit,updateLight,projectData,loadProject,parseModel,voxelise,equip,applyPose,neutralPose,presetPose,
    serializeRecord,handleFiles,undo,redo,frameScene,focusObject,refreshAll,editBlock,cellFromHit,history,cleanRender,actorSnapshot,restoreActor,makeTool,toolTextureName,setToolLighting,poseState};
}
main().catch(e=>{console.error(e);$('#load-message').textContent='Could not start the 3D editor: '+e.message+'. Please try a WebGL-capable browser.';});
