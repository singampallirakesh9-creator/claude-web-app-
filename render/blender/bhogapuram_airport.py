import bpy, math, os
from mathutils import Vector
# Bhogapuram Airport cinematic procedural scene. Rendered by Blender in CI.
bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete(use_global=False)
for d in bpy.data.materials: bpy.data.materials.remove(d)
scene=bpy.context.scene
scene.render.engine="BLENDER_EEVEE_NEXT"
scene.eevee.taa_render_samples=32
quality=os.environ.get("RENDER_QUALITY", "preview").lower()
if quality == "full":
 scene.render.resolution_x=1080; scene.render.resolution_y=1920
else:
 scene.render.resolution_x=720; scene.render.resolution_y=1280
scene.render.resolution_percentage=100
scene.render.fps=24; scene.frame_start=1; scene.frame_end=720
scene.world.color=(0.12,0.16,0.2)
scene.view_settings.view_transform="AgX"
def mat(name,color,metal=0,rough=.55,alpha=1):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,alpha); m.use_nodes=True
 p=m.node_tree.nodes.get("Principled BSDF"); p.inputs["Base Color"].default_value=(*color,alpha); p.inputs["Metallic"].default_value=metal; p.inputs["Roughness"].default_value=rough
 return m
grass=mat("Coastal green",(.16,.27,.13)); asphalt=mat("Runway asphalt",(.055,.068,.078)); concrete=mat("Apron concrete",(.32,.35,.36)); white=mat("Aircraft pearl",(.88,.91,.9),.35,.28); glass=mat("Blue reflective glass",(.035,.16,.22),.55,.18); steel=mat("Brushed aluminium",(.42,.48,.5),.7,.3); blue=mat("Airport blue",(.025,.16,.28)); yellow=mat("Safety yellow",(.95,.62,.08)); dark=mat("Rubber",(.012,.014,.017)); warm=mat("Warm interior",(.95,.62,.22))
def cube(n,loc,scale,ma,bev=.08):
 bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=n; o.dimensions=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(ma)
 if bev:
  mod=o.modifiers.new("Soft machined edges","BEVEL"); mod.width=bev; mod.segments=3
  o.modifiers.new("Weighted corner normals","WEIGHTED_NORMAL")
 return o
def cyl(n,loc,r,depth,ma,rot=(0,0,0)):
 bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r, depth=depth, location=loc, rotation=rot); o=bpy.context.object;o.name=n;o.data.materials.append(ma);return o
def uv(n,loc,scale,ma):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=20,ring_count=12,radius=1,location=loc);o=bpy.context.object;o.name=n;o.scale=scale;o.data.materials.append(ma);return o
def beam(n,a,b,r,ma):
 v=Vector(b)-Vector(a); o=cyl(n,(Vector(a)+Vector(b))/2,r,v.length,ma);o.rotation_mode="QUATERNION";o.rotation_quaternion=v.to_track_quat("Z","Y");return o
# broad coastal airfield
cube("Coastal airport grounds",(0,-.7,0),(300,1,230),grass,0)
cube("Runway",(0,-.12,-58),(225,.24,24),asphalt,.15)
cube("Taxiway",(0,-.08,-31),(190,.18,9),concrete,.1)
cube("Apron",(0,-.02,-3),(125,.22,42),concrete,.2)
for x in range(-105,106,14):
 cube("Runway centre dash",(x,.02,-58),(7,.035,.28),white,.01)
for x in range(-108,109,9):
 for z in (-69,-47): cube("Runway edge light",(x,.02,z),(.24,.12,.24),yellow,.03)
# terminal structure: long modern coastal roof, glazed concourse
cube("Terminal podium",(0,5,18),(92,10,30),white,.7)
cube("Glazed curtain wall",(0,5,2.85),(88,8.8,.38),glass,.08)
cube("Terminal upper glass",(0,9,11),(88,2.3,17),glass,.08)
cube("Roof fascia",(0,11,18),(98,1.3,33),steel,.55)
cube("Roof white canopy",(0,11.8,18),(101,.35,35),white,.16)
for x in range(-42,43,7):
 cube("Facade mullion",(x,5,2.58),(.22,9,.22),steel,.03)
 cube("Roof support",(x,4.9,4),(0.32,9,1.1),white,.05)
# entrance canopy and columns
cube("Dropoff canopy",(0,7,-3),(78,.6,13),white,.3)
for x in range(-34,35,8): cyl("Canopy column",(x,3,-5),.22,6,steel)
# terminal wings and parking access
for x in (-53,53):
 cube("Service annex",(x,3,15),(15,6,25),white,.4)
 cube("Annex glass",(x,3,2.4),(13,4.8,.25),glass,.04)
cube("Access road",(0,-.02,49),(180,.16,12),asphalt,.1)
for x in range(-85,86,13): cube("Road lane marking",(x,.08,49),(6,.025,.18),white,.01)
# control tower with glazed cab
cyl("ATC tower shaft",(54,12,13),2.3,24,white)
cube("ATC control cab",(54,25,13),(8,4.3,8),glass,.3)
cube("ATC roof",(54,27.4,13),(9,.5,9),steel,.15)
# radar mast
cyl("Radar mast",(54,29,13),.12,3,steel)
uv("Radar dome",(54,31,13),(1.1,.65,.65),white)
# runway signage and light poles
for x in (-96,96):
 for z in (-69,-47):
  cyl("Runway beacon pole",(x,1,z),.09,2,yellow)
# aircraft model oriented along X, nose positive X
plane=bpy.data.objects.new("Passenger jet",None);scene.collection.objects.link(plane)
def child_cube(n,loc,scale,ma,bevel=.04):
 o=cube(n,loc,scale,ma,bevel);o.parent=plane;return o
body=cyl("Fuselage",(0,0,0),1.05,23,white,(0,math.pi/2,0));body.parent=plane
nose=uv("Rounded nose",(12,0,0),(1.8,.92,.92),white);nose.parent=plane
tail=uv("Tail cone",(-11,0,0),(1.3,.95,.95),white);tail.parent=plane
child_cube("Main swept wing",(-.2,-.15,0),(8,.22,28),white,.08)
child_cube("Horizontal stabilizer",(-9.5,.4,0),(3.2,.16,10),white,.05)
child_cube("Vertical tail",(-9.6,1.4,0),(3.3,3.1,.22),blue,.08)
for z in (-5.2,5.2):
 eng=cyl("Jet engine",(-2,-1.0,z),.85,3.8,steel,(math.pi/2,0,0));eng.parent=plane
 intake=uv("Engine dark intake",(-2,-1.0,z-1.92),(.68,.68,.13),dark);intake.parent=plane
# landing gear
for x,z in ((7,0),(-4,-3),(-4,3)):
 gear=beam("Landing gear",(x,-.6,z),(x,-2,z),.13,steel);gear.parent=plane
 wheel=cyl("Tyre",(x,-2,z),.55,.34,dark,(math.pi/2,0,0));wheel.parent=plane
plane.location=(-82,3,-58)
plane.keyframe_insert(data_path="location",frame=260)
plane.location=(68,3,-58);plane.keyframe_insert(data_path="location",frame=430)
# parked aircraft silhouettes at gates
for i,x in enumerate((-42,-14,16,43)):
 p=bpy.data.objects.new("Parked aircraft",None);scene.collection.objects.link(p);p.location=(x,1,-9)
 b=cyl("Parked jet fuselage",(x,1,-9),.48,12,white,(0,math.pi/2,0))
 w=cube("Parked jet wings",(x,1,-9),(4,.12,10),steel,.04)
# ground service vehicles
for i,(x,z,c) in enumerate(((-35,9,(.85,.55,.08)),(-15,12,(.8,.84,.82)),(22,11,(.12,.35,.55)),(42,8,(.8,.18,.12)))):
 ma=mat("Vehicle paint "+str(i),c,.25,.32)
 cube("Airport service van",(x,1,z),(5,2.1,2.2),ma,.25)
 cube("Van windshield",(x+.2,1.8,z-1.12),(2.1,.8,.08),glass,.04)
 for dx in (-1.6,1.6):
  for dz in (-.9,.9): cyl("Vehicle wheel",(x+dx,.45,z+dz),.42,.22,dark,(math.pi/2,0,0))
# stylized human figures around entry for scale
skin=mat("Skin tone",(.48,.27,.16));shirt=mat("Clothing navy",(.04,.12,.22));shirt2=mat("Clothing ochre",(.55,.25,.08))
for i in range(14):
 x=-29+(i%7)*9; z=-1+(i//7)*4
 bodyp=cyl("Passenger torso",(x,1.05,z),.34,1.25,shirt if i%2 else shirt2)
 uv("Passenger head",(x,1.95,z),(.28,.3,.28),skin)
 for dx in (-.17,.17): beam("Passenger leg",(x+dx,.5,z),(x+dx,.05,z),.09,dark)
# trees/landscape along perimeter
trunk=mat("Tree trunks",(.19,.11,.06));leaf=mat("Coastal palms",(.06,.23,.1))
for x in range(-100,101,16):
 for z in (-91,83):
  cyl("Landscape tree trunk",(x,2,z),.35,4,trunk)
  uv("Tree crown",(x,4.5,z),(2,2.6,2),leaf)
# lights
world=bpy.data.worlds.new("Coastal daylight");scene.world=world;world.use_nodes=True;world.node_tree.nodes["Background"].inputs[0].default_value=(.24,.38,.52,1);world.node_tree.nodes["Background"].inputs[1].default_value=.45
bpy.ops.object.light_add(type="SUN", location=(0,80,60));sun=bpy.context.object;sun.data.energy=2.2;sun.rotation_euler=(math.radians(28),math.radians(-24),math.radians(-28))
bpy.ops.object.light_add(type="AREA", location=(0,35,10));area=bpy.context.object;area.data.energy=4200;area.data.shape="DISK";area.data.size=35;area.rotation_euler=(0,0,0)
# camera with 6 animated cinematic angles
bpy.ops.object.camera_add(location=(110,75,105));cam=bpy.context.object;scene.camera=cam;cam.data.lens=42
def aim(obj,point): obj.rotation_euler=(Vector(point)-obj.location).to_track_quat("-Z","Y").to_euler()
shots=[
 (1,(112,68,112),(0,5,4)),(121,(75,42,62),(0,6,12)),
 (241,(-70,25,30),(0,6,12)),(361,(-45,16,-83),(5,3,-48)),
 (481,(-92,10,-57),(15,4,-58)),(601,(35,125,38),(0,0,-12)),(720,(15,105,22),(0,2,-10))]
for f,pos,target in shots:
 cam.location=pos;aim(cam,target);cam.keyframe_insert(data_path="location",frame=f);cam.keyframe_insert(data_path="rotation_euler",frame=f)
# captions parented to camera, clean title-safe lower third
def caption(text,frame,end):
 cu=bpy.data.curves.new("Caption","FONT");cu.body=text;cu.size=.62;cu.extrude=.001
 ob=bpy.data.objects.new("Scene title",cu);scene.collection.objects.link(ob);ob.parent=cam;ob.location=(-7.5,-7.5,-19);ob.data.materials.append(white)
 ob.keyframe_insert(data_path="hide_render",frame=1);ob.hide_render=True
 ob.keyframe_insert(data_path="hide_render",frame=frame-1);ob.hide_render=False;ob.keyframe_insert(data_path="hide_render",frame=frame)
 ob.hide_render=True;ob.keyframe_insert(data_path="hide_render",frame=end+1)
caption("BHOGAPURAM INTERNATIONAL AIRPORT",1,120)
caption("A NEW GATEWAY FOR ANDHRA PRADESH",121,240)
caption("MODERN TERMINAL  |  PASSENGER EXPERIENCE",241,360)
caption("AIRCRAFT TAXIING TO THE RUNWAY",361,480)
caption("TAKEOFF  |  CONNECTING THE WORLD",481,600)
caption("BHOGAPURAM AIRPORT  |  AERIAL VIEW",601,720)
# linear camera motion, smooth object animation
for ob in bpy.data.objects:
 if ob.animation_data:
  for fc in ob.animation_data.action.fcurves:
   for kp in fc.keyframe_points: kp.interpolation="BEZIER"
scene.render.image_settings.file_format="FFMPEG";scene.render.ffmpeg.format="MPEG4";scene.render.ffmpeg.codec="H264";scene.render.ffmpeg.constant_rate_factor="MEDIUM";scene.render.filepath="/workspace/Bhogapuram_Airport_Explainer.mp4"
scene.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath="/workspace/Bhogapuram_Airport.blend")
bpy.ops.render.render(animation=True)
