var ECS3DControls = ["Rotation", "Height", "Scale", "Perspective X", "Perspective Y", "Convergence",
    "Red gain", "Green gain", "Blue gain", "Red offset", "Green offset", "Blue offset"];

function StereoTiming(left, right, offset) {
    var fps = left.frameRate;
    if (!left.hasVideo || !right.hasVideo || !(fps > 0) ||
        Math.abs(fps-right.frameRate)>0.00001 || left.width!==right.width ||
        left.height!==right.height || Math.abs(left.pixelAspect-right.pixelAspect)>0.00001)
        throw Error("Passende Videoformate erforderlich");
    var firstLeft = Math.max(0,-offset), firstRight = Math.max(0,offset);
    var frames = Math.min(Math.floor(left.duration*fps+0.0001)-firstLeft,
                          Math.floor(right.duration*fps+0.0001)-firstRight);
    if (!(frames>0) || offset!==Math.round(offset)) throw Error("Framebereich prüfen");
    return {fps:fps, left:firstLeft, right:firstRight, frames:frames};
}

function CreateStereoPair(left, right, offset) {
    var timing = StereoTiming(left,right,offset);
    var duration = timing.frames/timing.fps, width = left.width;
    var names = {}, name = "ECS3D Stereo", number = 1;
    for (var i=1;i<=app.project.numItems;i++) names[app.project.item(i).name]=true;
    while (names[name]) name="ECS3D Stereo "+(++number);
    var comp = app.project.items.addComp(name,2*width,left.height,left.pixelAspect,duration,timing.fps);
    function eye(source,label,first,x) {
        var layer=comp.layers.add(source);
        layer.name=label;
        layer.startTime=-first/timing.fps;
        layer.inPoint=0;
        layer.outPoint=duration;
        layer.property("ADBE Transform Group").property("ADBE Position").setValue([x,left.height/2]);
        return layer;
    }
    try {
        comp.comment="ECS3D.pair.v1";
        var a=eye(left,"Left",timing.left,width/2);
        var b=eye(right,"Right",timing.right,1.5*width);
        if (a.hasAudio && b.hasAudio) b.audioEnabled=false;
        SetupAlignment(b);
        a.selected=false;
        b.selected=true;
        comp.openInViewer();
        return comp;
    } catch (error) {
        comp.remove();
        throw error;
    }
}

// Compare changes between frames. Static backgrounds and constant exposure
// differences contribute nothing. Each candidate uses the same left frames.
function MotionTrace(text,layer,first,last,fps) {
    var trace=[], previous=null;
    for (var frame=first;frame<=last;frame++) {
        var pixels=[], delta=[];
        if (!SampleEye(text,layer,(frame+0.25)/fps,8,5,pixels,40,false))
            throw Error("Bilddaten fehlen.");
        if (previous) {
            for (var i=0;i<pixels.length;i++)
                delta.push(pixels[i][3]-previous[i][3]);
            trace.push(delta);
        }
        previous=pixels;
    }
    return trace;
}

function MotionOffset(a,b,minimum) {
    var best=-2, second=-2, offset=0;
    for (var shift=0;shift<=b.length-a.length;shift++) {
        var aa=0,bb=0,ab=0;
        for (var i=0;i<a.length;i++) {
            for (var j=0;j<a[i].length;j++) {
                var x=a[i][j], y=b[i+shift][j];
                aa+=x*x;
                bb+=y*y;
                ab+=x*y;
            }
        }
        if (!(aa>0 && bb>0)) continue;
        var score=ab/Math.sqrt(aa*bb);
        if (score>best) {
            second=best;
            best=score;
            offset=minimum+shift;
        } else if (score>second) second=score;
    }
    if (best<0.35 || best-second<0.025) throw Error("Keine eindeutige Bewegung");
    return offset;
}

function FindStereoOffset(left,right,center,guess,radius) {
    var timing=StereoTiming(left,right,guess), fps=timing.fps;
    var minimum=guess-radius, maximum=guess+radius;
    var low=Math.max(0,-minimum);
    var high=Math.min(Math.floor(left.duration*fps+0.0001),
                      Math.floor(right.duration*fps+0.0001)-maximum)-1;
    var first=Math.max(low,Math.min(center-24,high-48));
    var last=Math.min(high,first+48);
    if (last-first<8) throw Error("Framebereich prüfen");
    var active=app.project.activeItem;
    var temp=app.project.items.addComp("ECS3D Sync",left.width,left.height,left.pixelAspect,
        Math.max(left.duration,right.duration),fps);
    try {
        var a=temp.layers.add(left), b=temp.layers.add(right);
        var probe=temp.layers.addText("ECS3D");
        var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
        return MotionOffset(MotionTrace(text,a,first,last,fps),
            MotionTrace(text,b,first+minimum,last+maximum,fps),minimum);
    } finally {
        temp.remove();
        if (!app.project.activeItem || app.project.activeItem.id!==active.id) active.openInViewer();
    }
}

function AlignmentTarget(prepare) {
    var comp = app.project.activeItem;
    if (!comp || !comp.layers) throw new Error("Komposition öffnen.");
    var stereo = comp;
    if (comp.name === "CHD Anaglyph" || comp.name === "CHD Overlay 50%") {
        stereo = comp.layer(1).source;
        if (!stereo || stereo.name !== "CHD Stereo") throw new Error("CHD Stereo öffnen.");
    }
    if (comp.comment === "ECS3D.preview.v1") stereo = comp.layer(1).source;
    var isPair=(stereo.comment || "").split("\n").indexOf("ECS3D.pair.v1")>=0;
    var layer = stereo.name === "CHD Stereo" || isPair || stereo !== comp ? stereo.layer("Right") :
        (comp.selectedLayers.length === 1 ? comp.selectedLayers[0] : null);
    if (!layer) throw new Error("Rechte Ebene auswählen.");
    var effects = layer.property("ADBE Effect Parade");
    var align = null, controls = [], found = 0;
    for (var i = 1; i <= effects.numProperties; i++) {
        var effect = effects.property(i);
        if (effect.name === "ECS3D Align") align = effect;
        for (var j = 0; j < ECS3DControls.length; j++) {
            if (effect.name !== "ECS3D " + ECS3DControls[j]) continue;
            if (controls[j]) throw new Error("Doppelter Regler: " + effect.name);
            controls[j] = effect;
            found++;
            break;
        }
    }
    if (!align && !found && prepare) {
        SetupAlignment(layer);
        return AlignmentTarget(false);
    }
    function property(id) {
        if (align) return align.property(id);
        var control = controls[id-1];
        if (!control) throw new Error(stereo.name + " / " + layer.name + ": " + found +
            " von 12 Reglern gefunden. Es fehlt ECS3D " + ECS3DControls[id-1] + ".");
        return control.property(1);
    }
    var controller = null;
    if (align || found===12) {
        var expression = property(1).expression || "";
        if (expression.indexOf("comp(")===0 && expression.indexOf('.layer("ECS3D Controls")')>=0) {
            var owner = JSON.parse(expression.slice(5,expression.indexOf(').layer(')));
            for (var n=1;n<=app.project.numItems;n++) {
                var item=app.project.item(n);
                if (item.name===owner && item.layers) controller=item.layer("ECS3D Controls");
            }
            if (!controller) throw new Error("ECS3D Controls fehlt in "+owner+".");
        }
    }
    function editable(id) {
        if (!controller) return property(id);
        return controller.effect("ECS3D "+ECS3DControls[id-1]).property(1);
    }
    return {comp:comp, layer:layer, controller:controller, property:editable, needsSetup:!align && !found};
}

function ShowStereoCurves() {
    var target=AlignmentTarget(true), comp=target.comp, control=target.controller;
    var time=comp.time, linked=[];
    if (!control && comp.id===target.layer.containingComp.id) {
        throw new Error("Zuerst die gewünschte Stereo-Vorschau öffnen.");
    }
    if (!control) {
        if (comp.layer("ECS3D Controls")) throw new Error("ECS3D Controls ist bereits belegt.");
        for (var i=1;i<=app.project.numItems;i++) {
            var item=app.project.item(i);
            if (item.id!==comp.id && item.layers && item.name===comp.name)
                throw new Error("Bitte der Vorschau einen eindeutigen Namen geben.");
        }
        app.beginUndoGroup("ECS3D Steuerung in Vorschau");
        try {
            control=comp.layers.addNull(comp.duration);
            control.name="ECS3D Controls";
            control.moveToEnd();
            for (var id=1;id<=12;id++) {
                var source=target.property(id), name="ECS3D "+ECS3DControls[id-1];
                if (source.expression) throw new Error(name+" besitzt bereits eine Expression.");
                var slider=control.property("ADBE Effect Parade").addProperty("Slider Control");
                slider.name=name;
                var dest=slider.property(1);
                if (!source.numKeys) dest.setValue(source.value);
                for (var k=1;k<=source.numKeys;k++) {
                    var incoming=source.keyInInterpolationType(k), outgoing=source.keyOutInterpolationType(k);
                    if (incoming!==KeyframeInterpolationType.LINEAR || outgoing!==KeyframeInterpolationType.LINEAR)
                        throw new Error(name+" enthält nichtlineare Schlüssel.");
                    dest.setValueAtTime(source.keyTime(k),source.keyValue(k));
                    dest.setInterpolationTypeAtKey(k,incoming,outgoing);
                }
                linked.push(source);
                source.expression='comp('+JSON.stringify(comp.name)+').layer("ECS3D Controls").effect('+JSON.stringify(name)+')(1)';
                var actual=source.valueAtTime(time,false);
                if (source.expressionError || Math.abs(actual-dest.valueAtTime(time,true))>0.00001)
                    throw new Error("Verknüpfung fehlgeschlagen: "+name);
            }
        } catch (error) {
            while (linked.length) linked.pop().expression="";
            if (control) control.remove();
            throw error;
        } finally { app.endUndoGroup(); }
    }
    var owner=control.containingComp;
    if (owner.id!==comp.id) owner.openInViewer();
    owner.time=time;
    for (var j=1;j<=owner.numLayers;j++) owner.layer(j).selected=owner.layer(j).id===control.id;
    app.run("anim.reveal",{kind:"keyframes"});
    return owner.name+" / ECS3D Controls / Effects";
}

function SetupAlignment(layer) {
    var effects = layer.property("ADBE Effect Parade");
    var width = layer.width, cx = width / 2, cy = layer.height / 2;
    if (!(cx > 0 && cy > 0)) throw new Error("Videoebene auswählen.");
    function ref(index) { return 'effect("ECS3D ' + ECS3DControls[index] + '")(1)'; }
    var originalCount = effects.numProperties;
    app.beginUndoGroup("ECS3D einrichten");
    try {
        for (var i = 0; i < ECS3DControls.length; i++) {
            var slider = effects.addProperty("Slider Control");
            slider.name = "ECS3D " + ECS3DControls[i];
            slider.property(1).setValue(i === 2 || (i >= 6 && i <= 8) ? 1 : 0);
        }
        var pin = effects.addProperty("Corner Pin");
        for (var i = 0; i < 4; i++) {
            var x = i % 2 ? cx : -cx, y = i >= 2 ? cy : -cy;
            pin.property(i+1).expression = "var x="+x+",y="+y+",r="+ref(0)+"*Math.PI/180,s="+ref(2)+
                ",d=1+(x*"+ref(3)+"+y*"+ref(4)+")/"+width+";["+
                cx+"+"+ref(5)+"+s*(x*Math.cos(r)-y*Math.sin(r))/d,"+
                cy+"+(s*(x*Math.sin(r)+y*Math.cos(r))+"+ref(1)+")/d]";
        }
        var mix = effects.addProperty("Channel Mixer");
        for (var i = 0; i < 3; i++) {
            mix.property(1+i*5).expression = ref(6+i)+"*100";
            mix.property(4+i*4).expression = ref(9+i)+"*100";
        }
    } catch (error) {
        for (var i = effects.numProperties; i > originalCount; i--) effects.property(i).remove();
        throw error;
    } finally {
        app.endUndoGroup();
    }
}

// Find the largest centered rectangle inside every corrected eye quadrilateral.
// One zoom for the whole interval avoids visible pumping between keyframes.
function CropStereo(target,start,end) {
    var right=target.layer, stereo=right.containingComp, step=stereo.frameDuration;
    var w=right.width, h=right.height, cx=w/2, cy=h/2;
    if (stereo.width!==2*w || stereo.height!==h) throw new Error("Beschnitt benötigt Side-by-Side Full.");
    var first=Math.round(Math.max(start,right.inPoint)/step);
    var limit=Math.round(Math.min(end,right.outPoint)/step);
    if (first>=limit) throw new Error("Leerer Beschnittbereich.");
    var props=[], zoom=1;
    for (var id=1;id<=6;id++) props.push(target.property(id));
    for (var frame=first;frame<limit;frame++) {
        var p=[];
        for (var k=0;k<6;k++) p.push(props[k].valueAtTime(frame*step,true));
        var angle=p[0]*Math.PI/180, c=p[2]*Math.cos(angle), s=p[2]*Math.sin(angle);
        var corners=[];
        for (var i=0;i<4;i++) {
            var x=(i===0 || i===3) ? -cx : cx, y=i<2 ? -cy : cy;
            var d=1+(x*p[3]+y*p[4])/w;
            if (d<=0) throw new Error("Ungültige Perspektive bei Frame "+frame);
            corners.push([p[5]+(c*x-s*y)/d,(s*x+c*y+p[1])/d]);
        }
        for (var j=0;j<4;j++) {
            var a=corners[j], b=corners[(j+1)%4];
            var dx=b[0]-a[0], dy=b[1]-a[1];
            var distance=dy*a[0]-dx*a[1];
            var extent=Math.abs(dy)*cx+Math.abs(dx)*cy;
            if (distance>=extent-0.000001) continue;
            // Reserve two source pixels for edge filtering.
            distance-=2*Math.sqrt(dx*dx+dy*dy);
            if (distance<=0 || extent/distance>4) throw new Error("Zu wenig gemeinsame Bildfläche bei Frame "+frame);
            zoom=Math.max(zoom,extent/distance);
        }
    }
    var percent=Math.ceil(zoom*10000)/100;
    var name="ECS3D Stereo Crop", layer=stereo.layer(name), created=false;
    if (!layer && percent===100) return percent;
    app.beginUndoGroup("ECS3D Bildbeschnitt");
    try {
        if (!layer) {
            layer=stereo.layers.addSolid([0,0,0],name,stereo.width,h,stereo.pixelAspect,stereo.duration);
            created=true;
            layer.adjustmentLayer=true;
            layer.comment="ECS3D.crop.v1";
            var effect=layer.property("ADBE Effect Parade").addProperty("ECS3D Preview");
            if (!effect || effect.numProperties<3) throw new Error("ECS3D Preview über µGulp aktualisieren.");
            effect.property(1).setValue(12);
            layer.selected=false;
        }
        if (layer.comment!=="ECS3D.crop.v1" || !layer.enabled)
            throw new Error("Ebene ECS3D Stereo Crop prüfen.");
        var prop=layer.effect("ECS3D Preview").property(3);
        var before=prop.valueAtTime((first-1)*step,true), after=prop.valueAtTime(limit*step,true);
        var points=[];
        if (first>0) points.push([first-1,before]);
        points.push([first,percent]);
        if (limit-first>1) points.push([limit-1,percent]);
        if (limit*step<stereo.duration-step/2) points.push([limit,after]);
        for (var n=prop.numKeys;n>=1;n--) {
            var f=Math.round(prop.keyTime(n)/step);
            if (f>=first && f<limit) prop.removeKey(n);
        }
        for (var t=0;t<points.length;t++) {
            var time=points[t][0]*step;
            prop.setValueAtTime(time,points[t][1]);
            prop.setInterpolationTypeAtKey(prop.nearestKeyIndex(time),KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
        }
        layer.moveToBeginning();
        return percent;
    } catch (error) {
        if (created) layer.remove();
        throw error;
    } finally { app.endUndoGroup(); }
}

function AddLocalMatch(right, start, end, created) {
    var stereo = right.containingComp, name = "ECS3D Local Match", ranges = [];
    if (stereo.width !== 2 * right.width || stereo.height !== right.height)
        throw new Error("Lokaler Abgleich benötigt Side-by-Side Full mit Left links und Right rechts.");
    for (var i = 1; i <= stereo.numLayers; i++) {
        var layer = stereo.layer(i);
        if (!layer.adjustmentLayer || layer.outPoint <= start || layer.inPoint >= end) continue;
        var effect = layer.property("ADBE Effect Parade").property(name);
        if (!effect) continue;
        if (layer.enabled === false || effect.enabled === false)
            throw new Error("Vorhandenen lokalen Abgleich zuerst aktivieren.");
        ranges.push([layer.inPoint, layer.outPoint]);
    }
    // Fill gaps only, preserving manually edited effects in overlapping ranges.
    ranges.sort(function (a,b) { return a[0]-b[0]; });
    ranges.push([end,end]);
    for (var j = 0; j < ranges.length && start < end; j++) {
        if (ranges[j][0] > start) {
            var adjustment = stereo.layers.addSolid([0,0,0], name, stereo.width, stereo.height,
                stereo.pixelAspect, stereo.duration);
            created.push(adjustment);
            adjustment.adjustmentLayer = true;
            adjustment.inPoint = start;
            adjustment.outPoint = Math.min(end, ranges[j][0]);
            adjustment.selected = false;
            if (!adjustment.property("ADBE Effect Parade").addProperty(name))
                throw new Error("ECS3D Local Match fehlt. µGulp-Einrichtung ausführen und EffectCraft neu starten.");
        }
        start = Math.max(start, ranges[j][1]);
    }
    if (created.length && stereo.name !== "CHD Stereo") right.selected = true;
}

function ApplyAlignment(data, scope, customStart, customEnd, selection, mode, storeAnalysis, localMatch) {
    var created = [];
    app.beginUndoGroup("ECS3D Align");
    try {
        return WriteAlignment(data,scope,customStart,customEnd,selection,mode,storeAnalysis,localMatch,created);
    } catch (error) {
        while (created.length) created.pop().remove();
        throw error;
    } finally {
        app.endUndoGroup();
    }
}

function WriteAlignment(data, scope, customStart, customEnd, selection, mode, storeAnalysis, localMatch, created) {
    var keys = data.keys, region = data.region, fps = data.fps, color = data.color;
    if (!(keys instanceof Array) || !keys.length || !(fps > 0)) throw new Error("Invalid ECS3D data.");
    for (var i = 0; i < keys.length; i++) {
        if (keys[i].length !== 13 || (i && keys[i][0] <= keys[i - 1][0])) throw new Error("Invalid key order.");
        for (var j = 0; j < 13; j++) {
            if (typeof keys[i][j] !== "number" || !isFinite(keys[i][j])) throw new Error("Invalid key value.");
        }
    }
    var effect = AlignmentTarget();
    var comp = effect.comp;
    var layer = effect.layer;
    var step = comp.frameDuration;
    var epsilon = step / 10000;
    var start = layer.startTime;
    var end = layer.outPoint;
    var limited = !!region;
    if (region) {
        end = start + region[1];
        start += region[0];
    }
    start = Math.max(start, layer.inPoint);
    end = Math.min(end, layer.outPoint);
    limited = true;
    if (scope === "custom") {
        start = Math.max(start, customStart);
        end = Math.min(end, customEnd);
    } else if (scope === "work") {
        limited = true;
        start = Math.max(start, comp.workAreaStart);
        end = Math.min(end, comp.workAreaStart + comp.workAreaDuration);
    } else if (scope !== "source") {
        throw new Error("Unknown scope.");
    }
    if (!(step > 0 && Math.abs(step * fps - 1) < 0.00001 && end > start) ||
        Math.abs(start / step - Math.round(start / step)) > 0.0001 ||
        Math.abs(end / step - Math.round(end / step)) > 0.0001) {
        throw new Error("Use matching frame rates and an overlapping, frame-aligned range.");
    }
    if (localMatch) AddLocalMatch(layer, start, end, created);
    var linear = KeyframeInterpolationType.LINEAR;
    var point = layer.startTime + keys[0][0];
    if (mode === "point" && !_Inside(point)) throw new Error("Abspielkopf außerhalb der Auswahl.");
    var plans = [];
    var seen = {};
    var ids = selection.split(",");
    var useWindow = data.depthOptions && data.quality && (","+selection+",").indexOf(",6,") >= 0;
    if (useWindow && (data.depthOptions.window || (mode === "replace" &&
        layer.property("ADBE Effect Parade").property("ECS3D Window Right")))) ids.push("13","14");
    function _Inside(_time) {
        return _time >= start - epsilon && _time < end - epsilon;
    }
    function _HasKey(_prop, _time) {
        return _prop.numKeys && Math.abs(_prop.keyTime(_prop.nearestKeyIndex(_time)) - _time) < epsilon;
    }
    function _Sample(_time, _id) {
        var t = _time - layer.startTime;
        function value(index) {
            if (_id <= 12) return keys[index][_id];
            return data.depthOptions.window ? data.quality[index].depth.mask : 0;
        }
        for (var i = 1; i < keys.length; i++) {
            if (t <= keys[i][0]) {
                var a = keys[i - 1], b = keys[i];
                var weight = Math.max(0, (t - a[0]) / (b[0] - a[0]));
                return value(i-1) + weight * (value(i) - value(i-1));
            }
        }
        return value(keys.length-1);
    }
    // Capture both guards before changing any curve.
    for (var j = 0; j < ids.length; j++) {
        var id = Number(ids[j]);
        var windowEye = useWindow && (id === 13 || id === 14);
        if ((!windowEye && !(id >= 1 && id <= (color ? 12 : 6) && id === Math.floor(id))) || seen[id]) {
            throw new Error("Invalid or duplicate control number.");
        }
        seen[id] = true;
        var owner = id === 13 ? layer.containingComp.layer("Left") : layer;
        var prop = windowEye ? WindowProperty(owner,id===13) : effect.property(id);
        if (!prop || prop.expressionEnabled) throw new Error("Select editable controls without expressions.");
        var plan = { prop: prop, remove: [], add: [] };
        for (var k = prop.numKeys; k >= 1; k--) {
            if (prop.keyInInterpolationType(k) !== linear || prop.keyOutInterpolationType(k) !== linear) {
                throw new Error("Only linear curves can be updated safely.");
            }
            if (mode === "replace" && _Inside(prop.keyTime(k))) plan.remove.push(k);
        }
        if (limited) {
            var guards = [start - step, end];
            for (var g = 0; g < guards.length; g++) {
                var guard = guards[g];
                if (guard >= owner.inPoint - epsilon && guard < owner.outPoint - epsilon && !_HasKey(prop, guard)) plan.add.push([guard, prop.valueAtTime(guard, true)]);
            }
        }
        var guardCount = plan.add.length;
        if (mode === "point") {
            plan.add.push([point, keys[0][id]]);
            plans.push(plan);
            continue;
        }
        var times = [start];
        for (var n = 0; n < keys.length; n++) {
            var time = layer.startTime + keys[n][0];
            if (_Inside(time) && time > start + epsilon && time < end - step - epsilon) times.push(time);
        }
        if (end - start > step + epsilon) times.push(end - step);
        for (var t = 0; t < times.length; t++) {
            if (mode === "replace" || !_HasKey(prop, times[t])) {
                plan.add.push([times[t], _Sample(times[t], id)]);
            }
        }
        if (plan.add.length > (limited ? guardCount : 0)) plans.push(plan);
    }
    for (var p = 0; p < plans.length; p++) {
            var edit = plans[p];
            for (var r = 0; r < edit.remove.length; r++) edit.prop.removeKey(edit.remove[r]);
            for (var a = 0; a < edit.add.length; a++) {
                var pair = edit.add[a];
                edit.prop.setValueAtTime(pair[0], pair[1]);
                if (!_HasKey(edit.prop,pair[0])) throw new Error("Keyframe fehlt bei " + pair[0] + " s.");
                edit.prop.setInterpolationTypeAtKey(edit.prop.nearestKeyIndex(pair[0]), linear, linear);
            }
    }
    if (storeAnalysis) ProjectAnalysis(layer, data);
    return plans.length;
}

// Read the original footage before alignment. Small batches stay within the
// expression evaluator's time limit and avoid writing intermediate images.
function SampleEye(text, layer, time, width, height, pixels, batch, postEffects) {
    var dx = layer.width / width, dy = layer.height / height;
    var start = pixels.length;
    var end = Math.min(start + batch, width * height);
    text.expression = 'var l=thisComp.layer(' + layer.index + '),a=[];' +
        'for(var i=' + start + ';i<' + end + ';i++){' +
        'var v=l.sampleImage([(i%' + width + '+0.5)*' + dx +
        ',(Math.floor(i/' + width + ')+0.5)*' + dy + '],[' +
        dx/2 + ',' + dy/2 + '],'+(postEffects ? "true" : "false")+',time);' +
        'for(var k=0;k<3;k++)a.push(Math.round(v[k]*4096));}a.join(",")';
    var values = text.valueAtTime(time, false).text.split(",");
    if (values.length !== (end-start)*3) {
        if (batch > 10) return false;
        throw new Error(text.expressionError || "Bilddaten fehlen.");
    }
    for (var i = 0; i < values.length; i += 3) {
        var r = Number(values[i])/4096, g = Number(values[i+1])/4096, b = Number(values[i+2])/4096;
        pixels.push([r,g,b,0.299*r+0.587*g+0.114*b]);
    }
    return true;
}

function StereoMatches(left, right, w, h) {
    // Normalized patch correlation tolerates exposure differences.
    function score(a,b) {
        var x=0,y=0,xx=0,yy=0,xy=0;
        for (var j=-2;j<=2;j++) for (var i=-2;i<=2;i++) {
            var offset=j*w+i, u=left[a+offset][3], v=right[b+offset][3];
            x+=u; y+=v; xx+=u*u; yy+=v*v; xy+=u*v;
        }
        xx-=x*x/25; yy-=y*y/25;
        if (xx<0.002 || yy<0.002) return -1;
        return (xy-x*y/25)/Math.sqrt(xx*yy);
    }
    var pairs=[];
    for (var y=3;y<h-3;y+=3) for (var x=3;x<w-3;x+=3) {
        var a=y*w+x, best=-1, bx=0, by=0, candidates=[];
        var rx=Math.ceil(w*0.15), ry=Math.ceil(w*0.05);
        for (var v=Math.max(3,y-ry);v<=Math.min(h-4,y+ry);v++) {
            for (var u=Math.max(2,x-rx);u<=Math.min(w-3,x+rx);u++) {
                var s=score(a,v*w+u);
                if (s>0.75) candidates.push([u,v,s]);
                if (s>best) { best=s; bx=u; by=v; }
            }
        }
        if (best<0.85) continue;
        var unique=true;
        for (var k=0;k<candidates.length;k++) {
            var q=candidates[k];
            if (q[2]>best-0.035 && (Math.abs(q[0]-bx)>1 || Math.abs(q[1]-by)>1)) unique=false;
        }
        if (!unique) continue;
        var b=by*w+bx, above=score(a,b-w), below=score(a,b+w);
        // A good forward match must also identify the original patch in reverse.
        var consistent=true;
        for (var row=Math.max(2,by-ry);consistent && row<=Math.min(h-3,by+ry);row++) {
            for (var col=Math.max(2,bx-rx);col<=Math.min(w-3,bx+rx);col++) {
                if (Math.abs(row-y)<=1 && Math.abs(col-x)<=1) continue;
                if (score(row*w+col,b)>best-0.01) { consistent=false; break; }
            }
        }
        if (!consistent) continue;
        var delta=Math.max(-0.5,Math.min(0.5,(below-above)/(2*(2*best-above-below)+1e-9)));
        var dx=0;
        if (bx>2 && bx<w-3) {
            var before=score(a,b-1), after=score(a,b+1);
            dx=Clamp((after-before)/(2*(2*best-before-after)+1e-9),-0.5,0.5);
        }
        pairs.push({x:(bx+dx+0.5)/w-0.5,y:((by+delta+0.5)-h/2)/w,
            leftX:(x+0.5)/w-0.5,target:(y+0.5-h/2)/w,left:left[a],right:right[b]});
    }
    return pairs;
}

// AES3D selection and crossover. A fixed seed makes repeated analyses reproducible.
function EvolveStereo(seed, points, width, enabled, error) {
    var state = 42;
    function random() {
        state = state * 16807 % 2147483647;
        return state / 2147483647;
    }
    function evaluate(key) {
        var sum = 0;
        for (var i = 0; i < points.length; i++) sum += Math.abs(error(points[i], key));
        return {key:key, fitness:sum / points.length};
    }
    function rank(a, b) { return a.fitness - b.fitness; }
    var genes = [];
    for (var id = 1; id <= 5; id++) if (enabled(id)) genes.push(id);
    var initial = evaluate(seed);
    var population = [initial];
    var spread = [0, 0.5, width / 200, 0.015, 0.025, 0.025];
    var low = [0, -10, -width*0.12, 0.85, -0.2, -0.2];
    var high = [0, 10, width*0.12, 1.15, 0.2, 0.2];
    var generation = 0;
    while (genes.length && generation < 500 && population[0].fitness > 0.5) {
        var next = population.slice(0, 5);
        var radius = Math.pow(0.985, generation);
        while (next.length < 10) {
            var a = population[Math.floor(random()*Math.min(5,population.length))].key;
            var b = population[Math.floor(random()*Math.min(5,population.length))].key;
            var child = seed.slice();
            for (var j = 0; j < genes.length; j++) {
                var id = genes[j], choice = random();
                var value = a[id] + random()*(b[id]-a[id]);
                if (choice > 0.5) value += (2*random()-1)*spread[id]*radius;
                else if (choice > 0.25) value = random() < 0.5 ? a[id] : b[id];
                child[id] = Math.max(low[id], Math.min(high[id], value));
            }
            next.push(evaluate(child));
        }
        population = next.sort(rank);
        generation++;
    }
    return {key:population[0].key, generations:generation,
        beforePx:initial.fitness, afterPx:population[0].fitness};
}

function VerticalError(p,k,width) {
    var angle=k[1]*Math.PI/180;
    return width*((k[3]*(Math.sin(angle)*p.x+Math.cos(angle)*p.y)+k[2]/width)/
        (1+k[4]*p.x+k[5]*p.y)-p.target);
}

function MeanError(points,key,width) {
    if (!points.length) return null;
    var total=0;
    for (var i=0;i<points.length;i++) total+=Math.abs(VerticalError(points[i],key,width));
    return total/points.length;
}

// Compare nested models on points excluded from the fit. Prefer the simpler
// correction when a more flexible transform buys less than 0.05 pixels.
function ValidateGeometry(fit,initial,editable,validation,width) {
    if (validation.length<5) return "unchecked";
    var best=initial.slice(), label="original", score=MeanError(validation,best,width);
    var median=Quantile(validation.map(function(p){return Math.abs(VerticalError(p,best,width));}),0.5);
    function consider(candidate,name) {
        var error=MeanError(validation,candidate,width);
        if (error+0.05>=score) return;
        var middle=Quantile(validation.map(function(p){return Math.abs(VerticalError(p,candidate,width));}),0.5);
        if (middle>median+0.05) return;
        best=candidate;
        score=error;
        median=middle;
        label=name;
    }
    if (editable.indexOf(2)>=0) {
        var shift=initial.slice();
        shift[2]-=Quantile(fit.good.map(function(p){return VerticalError(p,initial,width);}),0.5);
        consider(shift,"height");
    }
    for (var limit=2;limit<=5;limit++) {
        if (limit===4) continue;
        var candidate=initial.slice();
        for (var id=1;id<=limit;id++) candidate[id]=fit.key[id];
        consider(candidate,limit===2 ? "rigid" : limit===3 ? "scale" : "projective");
    }
    for (var k=1;k<=5;k++) fit.key[k]=best[k];
    return label;
}

function HalfGrid(pixels,width,height) {
    var result=[];
    for (var y=0;y+1<height;y+=2) {
        for (var x=0;x+1<width;x+=2) {
            var i=y*width+x, pixel=[];
            for (var k=0;k<4;k++)
                pixel.push((pixels[i][k]+pixels[i+1][k]+pixels[i+width][k]+pixels[i+width+1][k])/4);
            result.push(pixel);
        }
    }
    return result;
}

function FitStereo(pairs, width, selected, initial, seed) {
    if (pairs.length<10) throw new Error("Zu wenige eindeutige Bildpaare: "+pairs.length);
    function median(values) {
        values.sort(function(a,b){return a-b;});
        var i=Math.floor(values.length/2);
        return (values[i]+values[values.length-1-i])/2;
    }
    function enabled(id) { return (","+selected+",").indexOf(","+id+",")>=0; }
    // Fit only vertical residuals. Horizontal disparity carries stereo depth.
    function error(p,k) {
        return VerticalError(p,k,width);
    }
    function loss(k) {
        var sum=0;
        for (var i=0;i<pairs.length;i++) {
            var e=error(pairs[i],k);
            sum+=Math.log(1+e*e/9);
        }
        return sum/pairs.length;
    }
    var key=seed && loss(seed)<loss(initial) ? seed.slice() : initial.slice();
    var steps=[0,2,width*0.025,0.04,0.04,0.04], best=loss(key);
    for (var pass=0;pass<20;pass++) {
        for (var id=1;id<=5;id++) {
            if (!enabled(id)) continue;
            var center=key[id], chosen=center;
            for (var sign=-1;sign<=1;sign+=2) {
                key[id]=center+sign*steps[id];
                var value=loss(key);
                if (value<best) { best=value; chosen=key[id]; }
            }
            key[id]=chosen;
            steps[id]*=0.72;
        }
    }
    var errors=[], good=[];
    for (var i=0;i<pairs.length;i++) errors.push(Math.abs(error(pairs[i],key)));
    var residual=median(errors);
    if (residual>width*0.005) throw new Error("Unsichere Justage: "+residual.toFixed(1)+" px");
    for (var i=0;i<pairs.length;i++) {
        if (Math.abs(error(pairs[i],key))<=Math.max(3,residual*3)) good.push(pairs[i]);
    }
    if (good.length<8) throw new Error("Zu wenige zuverlässige Bildpaare.");
    var evolution=EvolveStereo(key,good,width,enabled,error);
    key=evolution.key;
    errors=[];
    var before=0;
    for (var i=0;i<good.length;i++) {
        before+=Math.abs(error(good[i],initial));
        good[i].residual=error(good[i],key);
        errors.push(Math.abs(good[i].residual));
    }
    residual=median(errors);
    if (good[0].left) MatchColor(good,key,enabled);
    return {key:key,good:good,pairs:good.length,medianPx:residual,generations:evolution.generations,
        beforePx:before/good.length,seedPx:evolution.beforePx,afterPx:evolution.afterPx};
}

function Clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
}

function Quantile(values, fraction) {
    var sorted = values.slice().sort(function(a,b) { return a-b; });
    var index = (sorted.length-1)*fraction;
    var lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)]-sorted[lower])*(index-lower);
}

// Robust affine fit per channel. Gain adjusts contrast, offset adjusts black level.
// Keep locked coefficients in the model and ignore clipped highlights and shadows.
function MatchColor(points, key, enabled) {
    for (var channel=0; channel<3; channel++) {
        var gainId=7+channel, offsetId=10+channel;
        if (!enabled(gainId) && !enabled(offsetId)) continue;
        var x=[], y=[], slopes=[], offsets=[];
        for (var i=0; i<points.length; i++) {
            var a=points[i].right[channel], b=points[i].left[channel];
            if (a<=0.01 || b<=0.01 || a>=0.99 || b>=0.99) continue;
            x.push(a);
            y.push(b);
        }
        if (x.length<6) continue;
        var gain=key[gainId], offset=key[offsetId];
        if (enabled(gainId)) {
            for (var i=0; i<x.length; i++) {
                if (!enabled(offsetId)) {
                    if (x[i]>0.05) slopes.push((y[i]-offset)/x[i]);
                    continue;
                }
                for (var j=0; j<i; j++) {
                    if (Math.abs(x[i]-x[j])>0.10) slopes.push((y[i]-y[j])/(x[i]-x[j]));
                }
            }
            if (slopes.length>=5) gain=Clamp(Quantile(slopes,0.5),0.5,2);
        }
        if (enabled(offsetId)) {
            for (var i=0; i<x.length; i++) offsets.push(y[i]-gain*x[i]);
            offset=Clamp(Quantile(offsets,0.5),-0.25,0.25);
        }
        var oldError=[], newError=[];
        for (var i=0; i<x.length; i++) {
            oldError.push(Math.abs(key[gainId]*x[i]+key[offsetId]-y[i]));
            newError.push(Math.abs(gain*x[i]+offset-y[i]));
        }
        if (Quantile(newError,0.5)<Quantile(oldError,0.5)) {
            key[gainId]=gain;
            key[offsetId]=offset;
        }
    }
}

// Positive disparity (right minus left) is behind the screen.
// Keep horizontal disparity independent of the vertical alignment objective.
function DepthAt(points, key, width, options, editable, previous, elapsed, focus) {
    var angle=key[1]*Math.PI/180, disparities=[], samples=[];
    for (var i=0; i<points.length; i++) {
        var p=points[i];
        var projected=key[3]*(Math.cos(angle)*p.x-Math.sin(angle)*p.y)/(1+key[4]*p.x+key[5]*p.y);
        var disparity=100*(projected-p.leftX);
        disparities.push(disparity);
        var dx=p.leftX+0.5-focus[0], dy=p.target-focus[1];
        samples.push({x:p.leftX+0.5, disparity:disparity, distance:dx*dx+dy*dy});
    }
    var near=Quantile(disparities,0.05), far=Quantile(disparities,0.95);
    var low=-options.front-near, high=options.back-far;
    var shift=100*key[6]/width;
    if (editable && options.mode>0) {
        var weight=options.weight/100;
        var desired=low<=high ? -weight*near-(1-weight)*far : weight*low+(1-weight)*high;
        if (options.mode===2) desired=-near;
        if (options.mode===3) {
            samples.sort(function(a,b){return a.distance-b.distance;});
            if (samples[0].distance>0.01) throw new Error("Kein sicherer Bildpunkt beim Motiv.");
            var local=[];
            for (var i=0;i<Math.min(5,samples.length);i++)
                if (samples[i].distance<=samples[0].distance+0.0025) local.push(samples[i].disparity);
            desired=-Quantile(local,0.5);
        }
        if (previous && options.smooth>0) {
            var blend=1-Math.exp(-elapsed/options.smooth);
            desired=previous.shift+blend*(desired-previous.shift);
        }
        shift=options.mode===1 && low<=high ? Clamp(desired,low,high) : desired;
        key[6]=width*shift/100;
    }
    var edge=false, bins=[], front=near+shift, back=far+shift;
    for (var i=0;i<17;i++) bins.push(0);
    var limit=Math.max(0.01,options.front,options.back,Math.abs(front),Math.abs(back));
    for (var i=0;i<samples.length;i++) {
        var s=samples[i], d=s.disparity+shift;
        bins[Clamp(Math.round(8+8*d/limit),0,16)]++;
        if (d<0 && (s.x<0.1 || s.x+d/100>0.9)) edge=true;
    }
    return {front:front,back:back,shift:shift,bins:bins,limit:limit,edge:edge,
        exceeded:front < -options.front-0.001 || back > options.back+0.001,
        mask:Clamp(-front,0,10)};
}

function WindowProperty(layer, left) {
    var effects=layer.property("ADBE Effect Parade");
    var name=left ? "ECS3D Window Left" : "ECS3D Window Right";
    var wipe=effects.property(name);
    if (!wipe) {
        wipe=effects.addProperty("Linear Wipe");
        wipe.name=name;
        wipe.property(2).setValue(left ? 90 : 270);
    }
    return wipe.property(1);
}

// ScriptUI has no WebAssembly object. Read the frame-local Rust result through
// the host's post-effect sampler. Never use partially decoded measurements.
function ReadAnalysisPacket(text,time,columns) {
    var bytes=[], total=12, batch=1024;
    function uint32(i) {
        return (bytes[i] | bytes[i+1]<<8 | bytes[i+2]<<16 | bytes[i+3]<<24)>>>0;
    }
    while (bytes.length<total) {
        var first=bytes.length/3, end=Math.min(first+batch,Math.ceil(total/3));
        text.expression='var a=[],l=thisComp.layer(2);for(var i='+first+';i<'+end+';i++){'+
            'var p=l.sampleImage([2*(i%'+columns+')+1,2*Math.floor(i/'+columns+')+1],[0.5,0.5],true,time);'+
            'for(var k=0;k<3;k++)a.push(Math.round(p[k]*255));}a.join(",")';
        var part=text.valueAtTime(time,false).text.split(",");
        if (part.length!==(end-first)*3) {
            if (batch<=10 || !first) throw new Error(text.expressionError || "WASM-Daten fehlen.");
            batch=Math.floor(batch/2);
            continue;
        }
        for (var j=0;j<part.length;j++) bytes.push(Number(part[j]));
        if (!first) {
            if (uint32(0)!==0x31534345 || uint32(4)>100000) throw new Error("WASM-Datenformat ungültig.");
            total=12+uint32(4);
        }
    }
    var hash=2166136261;
    for (var i=12;i<total;i++) {
        hash^=bytes[i];
        hash=(hash+(hash<<1)+(hash<<4)+(hash<<7)+(hash<<8)+(hash<<24))>>>0;
    }
    if (hash!==uint32(8)) throw new Error("WASM-Prüfsumme ungültig.");
    var header="", cursor=12;
    while (cursor<total && bytes[cursor]!==10) header+=String.fromCharCode(bytes[cursor++]);
    cursor++;
    var fields=header.split(",").map(Number);
    if (fields.length!==17 || fields.some(function(v){return !isFinite(v);}) || (total-cursor)%9)
        throw new Error("WASM: "+header);
    var w=fields[0], h=fields[1], good=[], validation=[];
    function word(i) { return bytes[i]+256*bytes[i+1]; }
    for (;cursor<total;cursor+=9) {
        var point={leftX:(word(cursor+1)+0.5)/w-0.5,target:(word(cursor+3)+0.5-h/2)/w,
            x:(word(cursor+5)/256+0.5)/w-0.5,y:(word(cursor+7)/256+0.5-h/2)/w};
        (bytes[cursor] ? validation : good).push(point);
    }
    if (good.length<8) throw new Error("WASM: Zu wenige Punktpaare.");
    return {key:[0].concat(fields.slice(5)),good:good,validation:validation,pairs:good.length,
        coarsePairs:fields[2],generations:fields[3],seedPx:fields[4]};
}

function AnalyzeWasm(left,right,time,initial,editable,fine) {
    var stereo=right.containingComp, w=right.width, h=right.height, input=null, reader=null;
    var active=app.project.activeItem, eyes=[left,right];
    try {
        input=app.project.items.addComp("ECS3D Analysis Input",2*w,h,1,stereo.duration,1/stereo.frameDuration);
        for (var i=0;i<2;i++) {
            var eye=eyes[i], lens=eye.property("ADBE Effect Parade").property("ECS3D Lens");
            if (!eye.source || eye.timeRemapEnabled || Math.abs(eye.stretch-100)>0.0001 || (lens && lens.enabled))
                throw new Error("Zeitabbildung oder Objektivkorrektur benötigt JSX.");
            var layer=input.layers.add(eye.source);
            layer.startTime=eye.startTime;
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([(i+0.5)*w,h/2]);
        }
        reader=app.project.items.addComp("ECS3D Analysis Readback",2*w,h,1,stereo.duration,1/stereo.frameDuration);
        var source=reader.layers.add(input);
        var effect=source.property("ADBE Effect Parade").addProperty("ECS3D Analysis");
        if (!effect) throw new Error("ECS3D Analysis fehlt.");
        var mask=0;
        for (var j=0;j<editable.length;j++) mask|=1<<(editable[j]-1);
        effect.property(1).setValue(fine ? 1 : 0);
        effect.property(2).setValue(mask);
        for (var id=1;id<=12;id++) effect.property(id+2).setValue(initial[id]);
        var probe=reader.layers.addText("ECS3D");
        var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
        var fit=ReadAnalysisPacket(text,time,w);
        for (var k=1;k<=12;k++) if (editable.indexOf(k)<0) fit.key[k]=initial[k];
        fit.beforePx=MeanError(fit.good,initial,w);
        fit.afterPx=MeanError(fit.good,fit.key,w);
        return fit;
    } finally {
        if (reader) reader.remove();
        if (input) input.remove();
        if (!app.project.activeItem || app.project.activeItem.id!==active.id) active.openInViewer();
    }
}

function StartStereoAnalysis(interval, selection, replaceExisting, options, localMatch, cache) {
    var target = AlignmentTarget(), comp = target.comp, right = target.layer;
    var stereo = right.containingComp, left = stereo.layer("Left");
    if (!left || left.width !== right.width || left.height !== right.height)
        throw new Error("Gleich große Augen benötigt. Linke Ebene Left nennen.");
    var fps = 1 / comp.frameDuration;
    var start = comp.workAreaStart, duration = comp.workAreaDuration;
    var first = Math.round(Math.max(start, left.inPoint, right.inPoint) * fps);
    var end = Math.round(Math.min(start + duration, left.outPoint, right.outPoint) * fps);
    if (!(interval > 0) || first >= end) throw new Error("Intervall und Arbeitsbereich prüfen.");
    target = AlignmentTarget(true);
    for (var id = 1; id <= 12; id++) target.property(id);
    var stride = Math.max(1, Math.round(interval * fps)), frames = [];
    for (var f = first; f < end; f += stride) frames.push(f);
    if (frames[frames.length-1] !== end-1) frames.push(end-1);
    var result = {keys:[], automaticIds:[], quality:[], fps:fps, color:true, selection:selection, interval:interval, depthOptions:options,
        region:[first/fps-right.startTime, end/fps-right.startTime]};
    var width = options.fine ? 160 : 80, height = Math.max(16, 2*Math.round(right.height * width / right.width / 2));
    var scanFrame=first, previousImage=null, cuts={}, lastExtra=first, probes={};
    function scanScene() {
        var selected=stereo.selectedLayers, probe=stereo.layers.addText("ECS3D"), image=[];
        try {
            probe.enabled=false;
            var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
            if (!SampleEye(text,left,scanFrame/fps,10,8,image,80))
                while (image.length<80) SampleEye(text,left,scanFrame/fps,10,8,image,10);
        } finally {
            probe.remove();
            for (var j=0;j<selected.length;j++) selected[j].selected=true;
        }
        if (previousImage) {
            var difference=0;
            for (var i=0;i<image.length;i++) difference+=Math.abs(image[i][3]-previousImage[i][3]);
            difference/=image.length;
            if (difference>=0.16) {
                cuts[scanFrame]=true;
                frames.push(scanFrame-1,scanFrame);
                lastExtra=scanFrame;
            } else if (difference>=0.045 && scanFrame-lastExtra>=Math.max(1,Math.round(stride/4))) {
                frames.push(scanFrame);
                lastExtra=scanFrame;
            }
        }
        previousImage=image;
        scanFrame++;
        if (scanFrame===end) {
            frames.sort(function(a,b){return a-b;});
            frames=frames.filter(function(f,i){return !i || f!==frames[i-1];});
            var expanded=[];
            for (var k=0;k<frames.length;k++) {
                expanded.push(frames[k]);
                if (k+1<frames.length && frames[k+1]-frames[k]>1) {
                    var mid=Math.floor((frames[k]+frames[k+1])/2);
                    probes[mid]=true;
                    expanded.push(mid);
                }
            }
            frames=expanded;
        }
    }
    function checkInterpolation() {
        result.interpolationChecks=[];
        for (var i=result.keys.length-2;i>0;i--) {
            var key=result.keys[i], frame=Math.round((key[0]+right.startTime)*fps);
            if (!probes[frame]) continue;
            var prev=result.keys[i-1], next=result.keys[i+1], predicted=key.slice();
            var fraction=(key[0]-prev[0])/(next[0]-prev[0]);
            for (var j=1;j<=5;j++) predicted[j]=prev[j]+fraction*(next[j]-prev[j]);
            var quality=result.quality[i];
            var points=quality.references.map(function(r){return {x:r[2],y:r[3],target:r[1]};});
            var residual=MeanError(points,predicted,right.width);
            var keep=residual>options.tolerance && residual>quality.afterPx+0.1;
            result.interpolationChecks.push({frame:frame,error:residual,kept:keep});
            if (!keep) {
                result.keys.splice(i,1);
                result.quality.splice(i,1);
                result.automaticIds.splice(i,1);
            }
        }
    }
    var size = width * height, batch = 128, a = [], b = [];
    var compId = comp.id, layerId = right.id, leftId = left.id;
    var started = Date.now();

    function validate() {
        var current = AlignmentTarget();
        if (current.comp.id !== compId || current.layer.id !== layerId ||
            current.layer.containingComp.layer("Left").id !== leftId ||
            Math.abs(current.comp.workAreaStart-start)>1e-7 ||
            Math.abs(current.comp.workAreaDuration-duration)>1e-7)
            throw new Error("Komposition, Ebene oder Arbeitsbereich geändert. Analyse erneut starten.");
        return current;
    }

    var useWasm=options.wasm!==false;
    function fitSamples(initial,editable) {
        var seed=null, coarsePairs=0;
        if (options.fine) {
            var coarse=StereoMatches(HalfGrid(a,width,height),HalfGrid(b,width,height),width/2,height/2);
            coarsePairs=coarse.length;
            if (coarse.length>=10) {
                try { seed=FitStereo(coarse,right.width,editable.join(","),initial).key; }
                catch (error) { seed=null; }
            }
        }
        var matches=StereoMatches(a,b,width,height), training=[], validation=[];
        // Reserve spatially distributed matches before fitting or rejecting outliers.
        for (var m=0;m<matches.length;m++) {
            if (matches.length>=25 && m%5===2) validation.push(matches[m]);
            else training.push(matches[m]);
        }
        var fit=FitStereo(training,right.width,editable.join(","),initial,seed);
        fit.validation=validation;
        fit.coarsePairs=coarsePairs;
        return fit;
    }

    function measure(current, time) {
        var initial = [0], editable = [];
        for (var id = 1; id <= 12; id++) {
            var prop = current.property(id);
            initial.push(prop.valueAtTime(time, true));
            var locked = !replaceExisting && prop.numKeys &&
                Math.abs(prop.keyTime(prop.nearestKeyIndex(time))-time) < 0.0001/fps;
            if (!locked && (","+selection+",").indexOf(","+id+",") >= 0) editable.push(id);
        }
        var fit,validation,coarsePairs;
        if (useWasm) {
            try {
                fit=AnalyzeWasm(left,right,time,initial,editable,options.fine);
                validation=fit.validation;
                coarsePairs=fit.coarsePairs;
            } catch (error) {
                useWasm=false;
                result.fallback=String(error);
                return;
            }
        } else {
            fit=fitSamples(initial,editable);
            validation=fit.validation;
            coarsePairs=fit.coarsePairs;
        }
        var focus = [options.x/100, (options.y/100-0.5)*right.height/right.width];
        if (options.mode===3) {
            var marker=left.property("ADBE Effect Parade").property("ECS3D Focus");
            if (marker) {
                var point=marker.property(1).valueAtTime(time,false);
                focus=[point[0]/right.width,(point[1]-right.height/2)/right.width];
            }
        }
        var last=result.keys.length-1;
        if (cuts[Math.round(time*fps)]) last=-1;
        var elapsed=last<0 ? 0 : time-right.startTime-result.keys[last][0];
        if (last>=0 && options.geometrySmooth>0) {
            var candidate=fit.key.slice(), alpha=1-Math.exp(-elapsed/options.geometrySmooth);
            for (var g=1;g<=5;g++) {
                if (editable.indexOf(g)<0) continue;
                var old=result.keys[last][g];
                candidate[g]=old+alpha*(candidate[g]-old);
            }
            if (MeanError(fit.good,candidate,right.width)<=fit.afterPx+0.25) fit.key=candidate;
        }
        var model=options.validateGeometry ? ValidateGeometry(fit,initial,editable,validation,right.width) : "projective";
        fit.afterPx=MeanError(fit.good,fit.key,right.width);
        fit.medianPx=Quantile(fit.good.map(function(p){return Math.abs(VerticalError(p,fit.key,right.width));}),0.5);
        if (last>=0 && options.colorSmooth>0) {
            var blend=1-Math.exp(-elapsed/options.colorSmooth);
            for (var i=0;i<editable.length;i++) {
                var channel=editable[i];
                if (channel<7) continue;
                var prior=result.keys[last][channel];
                fit.key[channel]=prior+blend*(fit.key[channel]-prior);
            }
        }
        var depth=DepthAt(fit.good,fit.key,right.width,options,
            (","+editable.join(",")+",").indexOf(",6,")>=0,
            last<0 ? null : result.quality[last].depth,elapsed,focus);
        fit.key[0] = time-right.startTime;
        result.keys.push(fit.key);
        result.automaticIds.push(editable);
        result.quality.push({engine:useWasm ? "WASM" : "JSX",depth:depth,pairs:fit.pairs, medianPx:fit.medianPx, generations:fit.generations,
            beforePx:fit.beforePx, seedPx:fit.seedPx, afterPx:fit.afterPx,coarsePairs:coarsePairs,
            model:model,validation:{count:validation.length,before:MeanError(validation,initial,right.width),
                after:MeanError(validation,fit.key,right.width)},
            cut:!!cuts[Math.round(time*fps)], references:fit.good.map(function(p) {
                return [p.leftX,p.target,p.x,p.y,VerticalError(p,fit.key,right.width)];
            })});
        a = [];
        b = [];
    }

    // Never leave a temporary text layer in the project between UI callbacks.
    function sample(layer, time, pixels) {
        var previous = stereo.selectedLayers, probe = null, optical=null;
        var lens=layer.property("ADBE Effect Parade").property("ECS3D Lens");
        var cacheKey=null;
        if (cache && layer.source && !layer.timeRemapEnabled && !(lens && lens.enabled)) {
            cacheKey=[stereo.id,layer.id,layer.source.id,layer.startTime,layer.stretch,time,width,height].join("/");
            if (cache[cacheKey]) {
                var stored=cache[cacheKey];
                for (var k=0;k<stored.length;k++) pixels.push(stored[k]);
                return;
            }
        }
        try {
            if (lens && lens.enabled) {
                optical=layer.duplicate();
                var effects=optical.property("ADBE Effect Parade");
                for (var j=effects.numProperties;j>=1;j--)
                    if (effects.property(j).name!=="ECS3D Lens") effects.property(j).remove();
            }
            probe = stereo.layers.addText("ECS3D");
            probe.enabled = false;
            var text = probe.property("ADBE Text Properties").property("ADBE Text Document");
            if (!SampleEye(text,optical || layer,time,width,height,pixels,batch,!!optical)) batch = Math.max(10,Math.floor(batch/2));
            if (cacheKey && pixels.length===size) {
                if (cache.order.length>=24) delete cache[cache.order.shift()];
                cache.order.push(cacheKey);
                cache[cacheKey]=pixels;
            }
        } finally {
            if (probe) probe.remove();
            if (optical) optical.remove();
            for (var i=0;i<previous.length;i++) previous[i].selected = true;
        }
    }

    function step() {
        var current = validate();
        if (options.adaptive && scanFrame<end) {
            scanScene();
            return {done:false,percent:Math.floor(20*(scanFrame-first)/(end-first)),
                label:"Szenenprüfung "+(scanFrame-first)+" / "+(end-first)};
        }
        if (result.keys.length === frames.length) {
            if (options.adaptive) checkInterpolation();
            var previous=ProjectAnalysis(right);
            var hasEditable=result.automaticIds.some(function(ids){return ids.length>0;});
            RememberAutomaticValues(result,previous,replaceExisting);
            return {done:true, result:result, count:ApplyAlignment(result,"work",0,0,selection,
                replaceExisting ? "replace" : "keep",hasEditable || !previous,localMatch)};
        }
        var time = frames[result.keys.length]/fps;
        if (useWasm) measure(current,time);
        else if (a.length < size) sample(left,time,a);
        else if (b.length < size) sample(right,time,b);
        else measure(current,time);
        var index = result.keys.length;
        var fraction = (index + (a.length+b.length)/(2*size+batch)) / frames.length;
        var elapsed = (Date.now()-started)/1000;
        var remaining = fraction > 0 ? Math.ceil(elapsed*(1-fraction)/fraction) : 0;
        var phase = useWasm ? "Rust/WASM" : a.length < size ? "JSX Links" : b.length < size ? "JSX Rechts" : "JSX Evolution";
        var label = index === frames.length ? "Keyframes setzen" :
            (index+1)+" / "+frames.length+" · "+(frames[index]/fps).toFixed(2)+" s · "+phase;
        if (remaining > 0 && index < frames.length)
            label += " · noch ca. "+Math.floor(remaining/60)+" min "+remaining%60+" s";
        return {done:false, percent:Math.min(99,Math.floor(options.adaptive ? 20+80*fraction : 100*fraction)), label:label};
    }
    return {step:step};
}

// Keep the last computed value for protected keys, independently of manual edits.
function AutomaticCurves(saved) {
    if (saved && saved.automaticCurves) return saved.automaticCurves;
    var curves = {};
    if (!saved) return curves;
    for (var id=1;id<=12;id++) {
        if (id>6 && !saved.color) continue;
        if (saved.selection && (","+saved.selection+",").indexOf(","+id+",")<0) continue;
        curves[id]=[];
        for (var i=0;i<saved.keys.length;i++)
            curves[id].push([saved.keys[i][0],saved.keys[i][id]]);
    }
    return curves;
}

function RememberAutomaticValues(result,previous,replaceExisting) {
    var curves=AutomaticCurves(previous), epsilon=0.0001/result.fps;
    for (var id=1;id<=12;id++) {
        var old=curves[id] || [], merged=[], index=0;
        if (replaceExisting && (","+result.selection+",").indexOf(","+id+",")>=0) {
            old=old.filter(function (point) {
                return point[0]<result.region[0]-epsilon || point[0]>=result.region[1]-epsilon;
            });
        }
        for (var i=0;i<result.keys.length;i++) {
            var key=result.keys[i];
            if (result.automaticIds[i].indexOf(id)<0) continue;
            while (index<old.length && old[index][0]<key[0]-epsilon) merged.push(old[index++]);
            if (index<old.length && Math.abs(old[index][0]-key[0])<=epsilon) index++;
            merged.push([key[0],key[id]]);
        }
        curves[id]=merged.concat(old.slice(index));
    }
    result.automaticCurves=curves;
    delete result.automaticIds;
}

function ProjectAnalysis(layer, data) {
    var prefix="ECS3D.analysis.v1=", lines=(layer.comment || "").split("\n");
    var index=-1;
    for (var i=0;i<lines.length;i++) if (lines[i].indexOf(prefix)===0) index=i;
    if (!data) return index<0 ? null : JSON.parse(lines[index].slice(prefix.length));
    var record=prefix+JSON.stringify(data);
    if (index>=0) lines[index]=record;
    else if (!lines[0] && lines.length===1) lines[0]=record;
    else lines.push(record);
    layer.comment=lines.join("\n");
}

(function (_host) {
    var panel = _host instanceof Panel ? _host : new Window("palette", "ECS3D", undefined, {resizeable:true});
    panel.orientation = "column";
    panel.alignChildren = ["fill", "top"];
    var data = null;
    var settingsLayer = null;
    panel.spacing = 5;
    panel.margins = 8;
    // Embedded catalog keeps the installed ScriptUI panel self-contained.
    // BEGIN generated i18x
    var locales=["en-US","de-DE","es-ES","fr-FR","ja-JP","ko-KR","ru-RU","zh-CN"];
    var catalog={
        "Use Rust/WASM analysis<context=\"ECS3D panel\"/>": ["Use Rust/WASM analysis","Rust/WASM-Analyse verwenden","Usar análisis Rust/WASM","Analyse Rust/WASM","Rust/WASM 解析を使用","Rust/WASM 분석 사용","Анализ Rust/WASM","使用 Rust/WASM 分析"],
        "Edit in image<context=\"ECS3D panel\"/>": ["Edit in image","Im Bild bearbeiten","Editar en la imagen","Modifier dans l’image","画像上で編集","영상에서 편집","Править на изображении","在图像中编辑"],
        "Read image points<context=\"ECS3D panel\"/>": ["Read image points","Bildpunkte in die Felder übernehmen","Leer puntos de la imagen","Lire les points de l’image","画像上の点を読み込む","영상 좌표 읽기","Считать координаты точек","读取图像坐标"],
        "Compact view<context=\"ECS3D panel\"/>": ["Compact view","Kompaktansicht","Vista compacta","Vue compacte","コンパクト表示","간단히 보기","Компактный вид","紧凑视图"],
        "Composition range<context=\"ECS3D panel\"/>": ["Composition range","Zeitbereich der Komposition","Rango de composición","Plage de composition","コンポジション範囲","컴포지션 범위","Диапазон композиции","合成范围"],
        "Work area<context=\"ECS3D panel\"/>": ["Work area","Arbeitsbereich","Área de trabajo","Zone de travail","作業領域","작업 영역","Рабочая область","工作区"],
        "Custom seconds<context=\"ECS3D panel\"/>": ["Custom seconds","Eigene Sekunden","Segundos personalizados","Secondes définies","秒数を指定","초 단위 지정","Задать секунды","自定义秒数"],
        "Entire analysis<context=\"ECS3D panel\"/>": ["Entire analysis","Gesamte Analyse","Análisis completo","Analyse entière","解析全体","전체 분석","Весь анализ","全部分析"],
        "From<context=\"ECS3D panel\"/>": ["From","Von","Desde","De","開始","시작","От","起点"],
        "End (exclusive)<context=\"ECS3D panel\"/>": ["End (exclusive)","Bis (exkl.)","Fin (excl.)","Fin (exclue)","終了（含まず）","끝(제외)","До (искл.)","终点（不含）"],
        "Adaptive preview<context=\"ECS3D panel\"/>": ["Adaptive preview","Adaptive Vorschau","Vista adaptativa","Aperçu adaptatif","自動解像度","적응형 미리보기","Адаптивный просмотр","自适应预览"],
        "Set up right layer<context=\"ECS3D panel\"/>": ["Set up right layer","Rechte Ebene einrichten","Preparar capa derecha","Configurer le calque droit","右レイヤーを設定","오른쪽 레이어 설정","Настроить правый слой","设置右图层"],
        "Read at playhead<context=\"ECS3D panel\"/>": ["Read at playhead","Werte am Abspielkopf lesen","Leer en el cabezal","Lire à la tête de lecture","現在値を取得","현재 값 읽기","Считать текущие значения","读取当前位置"],
        "Red/cyan anaglyph<context=\"ECS3D panel\"/>": ["Red/cyan anaglyph","Anaglyph Rot/Cyan","Anaglifo rojo/cian","Anaglyphe rouge/cyan","赤・シアン","적청 입체","Красный/циан","红青立体"],
        "Overlay<context=\"ECS3D panel\"/>": ["Overlay","Überlagerung","Superposición","Superposition","重ね合わせ","겹치기","Наложение","叠加"],
        "Difference<context=\"ECS3D panel\"/>": ["Difference","Differenz","Diferencia","Différence","差分","차이","Разность","差值"],
        "Left<context=\"ECS3D panel\"/>": ["Left","Links","Izquierda","Gauche","左","왼쪽","Левый","左"],
        "Right<context=\"ECS3D panel\"/>": ["Right","Rechts","Derecha","Droite","右","오른쪽","Правый","右"],
        "Rows<context=\"ECS3D panel\"/>": ["Rows","Zeilenweise","Filas","Lignes","行交互","행 교차","По строкам","逐行交错"],
        "Columns<context=\"ECS3D panel\"/>": ["Columns","Spaltenweise","Columnas","Colonnes","列交互","열 교차","По столбцам","逐列交错"],
        "Swap eyes<context=\"ECS3D panel\"/>": ["Swap eyes","Augen tauschen","Invertir ojos","Inverser les yeux","左右を交換","좌우 교환","Поменять глаза","交换左右眼"],
        "Stereo preview<context=\"ECS3D panel\"/>": ["Stereo preview","Stereo-Vorschau","Vista estéreo","Aperçu stéréo","立体プレビュー","입체 미리보기","Стереопросмотр","立体预览"],
        "Original / corrected<context=\"ECS3D panel\"/>": ["Original / corrected","Original / Korrektur umschalten","Original / corregido","Original / corrigé","元画像／補正","원본 / 보정","Оригинал / коррекция","原图／校正"],
        "Original active · enable correction<context=\"ECS3D panel\"/>": ["Original active · enable correction","Original aktiv · Korrektur einschalten","Original activo · corregir","Original actif · corriger","元画像表示中・補正する","원본 표시 중 · 보정 켜기","Оригинал · включить коррекцию","原图显示中 · 启用校正"],
        "Create output composition<context=\"ECS3D panel\"/>": ["Create output composition","Ausgabe-Komposition für gewählte Ansicht erstellen","Crear composición de salida","Créer la composition de sortie","出力コンポジションを作成","출력 컴포지션 만들기","Создать выходную композицию","创建输出合成"],
        "Editable preview keyframes<context=\"ECS3D panel\"/>": ["Editable preview keyframes","Editierbare Keyframes in der Vorschau","Fotogramas clave editables","Images clés modifiables","編集可能なキーフレーム","키프레임 편집","Ключи в окне просмотра","编辑预览关键帧"],
        "Previous keyframe<context=\"ECS3D panel\"/>": ["Previous keyframe","Voriger Keyframe","Clave anterior","Clé précédente","前のキー","이전 키","Предыдущий ключ","上一关键帧"],
        "Next keyframe<context=\"ECS3D panel\"/>": ["Next keyframe","Nächster Keyframe","Clave siguiente","Clé suivante","次のキー","다음 키","Следующий ключ","下一关键帧"],
        "Follow playhead<context=\"ECS3D panel\"/>": ["Follow playhead","Regler beim Verschieben des Abspielkopfs aktualisieren","Seguir el cabezal","Suivre la tête de lecture","再生位置に追従","재생 위치 따라가기","Следить за курсором","跟随播放头"],
        "Geometry<context=\"ECS3D panel\"/>": ["Geometry","Geometrie","Geometría","Géométrie","幾何補正","기하 보정","Геометрия","几何"],
        "Convergence<context=\"ECS3D panel\"/>": ["Convergence","Konvergenz","Convergencia","Convergence","輻輳","수렴","Конвергенция","会聚"],
        "Color<context=\"ECS3D panel\"/>": ["Color","Farbe","Color","Couleur","色","색상","Цвет","颜色"],
        "Analysis<context=\"ECS3D panel\"/>": ["Analysis","Analyse","Análisis","Analyse","解析","분석","Анализ","分析"],
        "Points<context=\"ECS3D panel\"/>": ["Points","Punkte","Puntos","Points","対応点","대응점","Точки","匹配点"],
        "Manual<context=\"ECS3D panel\"/>": ["Manual","Unverändert / manuell","Manual","Manuel","手動","수동","Вручную","手动"],
        "Automatic<context=\"ECS3D panel\"/>": ["Automatic","Automatisch","Automático","Automatique","自動","자동","Автоматически","自动"],
        "Foreground at screen depth<context=\"ECS3D panel\"/>": ["Foreground at screen depth","Vordergrund auf Nullebene","Primer plano en pantalla","Premier plan à l’écran","前景を画面位置に","전경을 화면에","Передний план на экране","前景置于屏幕平面"],
        "Subject at screen depth<context=\"ECS3D panel\"/>": ["Subject at screen depth","Motiv auf Nullebene","Sujeto en pantalla","Sujet à l’écran","被写体を画面位置に","피사체를 화면에","Объект на экране","主体置于屏幕平面"],
        "Front (%)<context=\"ECS3D panel\"/>": ["Front (%)","Vor der Leinwand (%)","Delante (%)","Devant (%)","手前 (%)","앞 (%)","Перед экраном (%)","屏前 (%)"],
        "Behind (%)<context=\"ECS3D panel\"/>": ["Behind (%)","Dahinter (%)","Detrás (%)","Derrière (%)","奥 (%)","뒤 (%)","За экраном (%)","屏后 (%)"],
        "Front weight (%)<context=\"ECS3D panel\"/>": ["Front weight (%)","Gewicht vorn (%)","Peso frontal (%)","Poids avant (%)","前景の重み (%)","전경 가중치 (%)","Вес переднего плана (%)","前景权重 (%)"],
        "Smoothing (s)<context=\"ECS3D panel\"/>": ["Smoothing (s)","Glättung (s)","Suavizado (s)","Lissage (s)","平滑化 (秒)","평활화 (초)","Сглаживание (с)","平滑（秒）"],
        "Subject X (%)<context=\"ECS3D panel\"/>": ["Subject X (%)","Motiv X (%)","Sujeto X (%)","Sujet X (%)","被写体 X (%)","피사체 X (%)","Объект X (%)","主体 X (%)"],
        "Add subject point<context=\"ECS3D panel\"/>": ["Add subject point","Motivpunkt anlegen","Crear punto del sujeto","Créer un point cible","被写体点を作成","피사체 지점 추가","Задать точку объекта","添加主体点"],
        "Automatic floating window<context=\"ECS3D panel\"/>": ["Automatic floating window","Floating Window automatisch setzen","Ventana flotante automática","Fenêtre flottante automatique","フローティングウィンドウ自動設定","자동 플로팅 윈도우","Автоматическое плавающее окно","自动浮动窗口"],
        "Color smoothing (s)<context=\"ECS3D panel\"/>": ["Color smoothing (s)","Farbglättung (s)","Suavizado de color (s)","Lissage couleur (s)","色の平滑化 (秒)","색상 평활화 (초)","Сглаживание цвета (с)","颜色平滑（秒）"],
        "Pair<context=\"ECS3D panel\"/>": ["Pair","Paar","Par","Paire","ペア","쌍","Пара","点对"],
        "Show pair<context=\"ECS3D panel\"/>": ["Show pair","Paar anzeigen","Mostrar par","Afficher la paire","ペアを表示","쌍 표시","Показать пару","显示点对"],
        "Save pair<context=\"ECS3D panel\"/>": ["Save pair","Paar übernehmen","Guardar par","Enregistrer la paire","ペアを保存","쌍 저장","Сохранить пару","保存点对"],
        "Refit geometry at this point<context=\"ECS3D panel\"/>": ["Refit geometry at this point","Geometrie an diesem Justagepunkt neu optimieren","Reajustar geometría aquí","Réajuster la géométrie ici","この位置の幾何補正を再計算","현재 지점 기하 재계산","Уточнить геометрию здесь","重新优化此处几何"],
        "Interval (s)<context=\"ECS3D panel\"/>": ["Interval (s)","Intervall (Sekunden)","Intervalo (s)","Intervalle (s)","間隔 (秒)","간격 (초)","Интервал (с)","间隔（秒）"],
        "Two-stage search (80 and 160 px)<context=\"ECS3D panel\"/>": ["Two-stage search (80 and 160 px)","Zweistufige Suche (80 und 160 Pixel breit)","Búsqueda en dos etapas (80 y 160 px)","Recherche en deux passes (80 et 160 px)","2段階探索 (80・160 px)","2단계 탐색 (80, 160 px)","Два прохода (80 и 160 пикс.)","两阶段搜索（80 和 160 像素）"],
        "Prefer simpler geometry using validation points<context=\"ECS3D panel\"/>": ["Prefer simpler geometry using validation points","Einfachere Geometrie anhand von Kontrollpunkten bevorzugen","Preferir geometría simple según puntos de control","Privilégier la géométrie simple selon les points de contrôle","検証点に基づき単純な補正を優先","검증점에 따라 단순한 보정 우선","Предпочитать простую модель по контрольным точкам","依据验证点优先采用简单模型"],
        "Detect cuts and large changes<context=\"ECS3D panel\"/>": ["Detect cuts and large changes","Szenenschnitte und starke Bildänderungen prüfen","Detectar cortes y cambios fuertes","Détecter les coupes et changements importants","カットと大きな変化を検出","장면 전환과 큰 변화 감지","Искать склейки и резкие изменения","检测切镜和显著变化"],
        "Cache samples<context=\"ECS3D panel\"/>": ["Cache samples","Bildproben puffern","Guardar muestras","Mémoriser les échantillons","サンプルをキャッシュ","샘플 캐시","Кэшировать отсчёты","缓存采样"],
        "Clear cache<context=\"ECS3D panel\"/>": ["Clear cache","Puffer leeren","Vaciar caché","Vider le cache","キャッシュを消去","캐시 지우기","Очистить кэш","清空缓存"],
        "Error (px)<context=\"ECS3D panel\"/>": ["Error (px)","Fehler (px)","Error (px)","Erreur (px)","誤差 (px)","오차 (px)","Ошибка (пикс.)","误差（像素）"],
        "Geometry smoothing (s)<context=\"ECS3D panel\"/>": ["Geometry smoothing (s)","Geometrie glätten (Sekunden)","Suavizado geométrico (s)","Lissage géométrique (s)","幾何補正の平滑化 (秒)","기하 평활화 (초)","Сглаживание геометрии (с)","几何平滑（秒）"],
        "Apply local stereo matching<context=\"ECS3D panel\"/>": ["Apply local stereo matching","Lokalen Stereoabgleich anwenden","Aplicar ajuste estéreo local","Appliquer la correction stéréo locale","局所ステレオ補正を適用","국소 입체 보정 적용","Локальная стереокоррекция","应用局部立体匹配"],
        "Analyze work area and set keyframes<context=\"ECS3D panel\"/>": ["Analyze work area and set keyframes","Arbeitsbereich analysieren und Keyframes setzen","Analizar área y crear fotogramas clave","Analyser la zone et créer les images clés","作業領域を解析してキーを設定","작업 영역 분석 및 키 설정","Анализировать область и создать ключи","分析工作区并设置关键帧"],
        "Restore automatic geometry<context=\"ECS3D panel\"/>": ["Restore automatic geometry","Automatische Geometrie wiederherstellen","Restaurar geometría automática","Restaurer la géométrie automatique","自動幾何補正を復元","자동 기하 보정 복원","Вернуть автоматическую геометрию","恢复自动几何校正"],
        "Set up lens correction for both eyes<context=\"ECS3D panel\"/>": ["Set up lens correction for both eyes","Objektivkorrektur für beide Augen einrichten","Configurar corrección de lentes","Configurer la correction optique","両眼のレンズ補正を設定","양쪽 렌즈 보정 설정","Настроить коррекцию объективов","设置双眼镜头校正"],
        "Crop after analysis and restore<context=\"ECS3D panel\"/>": ["Crop after analysis and restore","Bildränder nach Analyse und Wiederherstellung beschneiden","Recortar al analizar y restaurar","Recadrer après analyse et restauration","解析・復元後に切り抜く","분석 및 복원 후 자르기","Кадрировать после анализа и восстановления","分析及恢复后裁剪"],
        "Calculate common crop<context=\"ECS3D panel\"/>": ["Calculate common crop","Gemeinsamen Bildbeschnitt berechnen","Calcular recorte común","Calculer le recadrage commun","共通範囲を計算","공통 자르기 계산","Рассчитать общее кадрирование","计算共同裁剪区域"],
        "Restore automatic color<context=\"ECS3D panel\"/>": ["Restore automatic color","Automatische Farbe wiederherstellen","Restaurar color automático","Restaurer la couleur automatique","自動色補正を復元","자동 색상 복원","Вернуть автоматический цвет","恢复自动颜色校正"],
        "Edit local matching mask<context=\"ECS3D panel\"/>": ["Edit local matching mask","Freie Maske für lokalen Abgleich bearbeiten","Editar máscara de ajuste local","Modifier le masque de correction locale","局所補正マスクを編集","국소 보정 마스크 편집","Изменить маску локальной коррекции","编辑局部校正蒙版"],
        "Live adjustment (set keyframes)<context=\"ECS3D panel\"/>": ["Live adjustment (set keyframes)","Live-Justage (Keyframe beim Ändern setzen)","Ajuste en vivo con claves","Réglage en direct avec clés","リアルタイム調整（キー設定）","실시간 조정 및 키 설정","Ставить ключи при правке","实时调整并设置关键帧"],
        "Correct this frame only<context=\"ECS3D panel\"/>": ["Correct this frame only","Nur dieses Einzelbild korrigieren","Corregir solo este fotograma","Corriger cette image uniquement","このフレームのみ補正","현재 프레임만 보정","Исправить только этот кадр","仅校正当前帧"],
        "Key selected values<context=\"ECS3D panel\"/>": ["Key selected values","Markierte Werte als Justagepunkt setzen","Crear claves de valores seleccionados","Créer les clés des valeurs sélectionnées","選択値にキーを設定","선택 값에 키 설정","Создать ключи выбранных значений","为选中值设置关键帧"],
        "Replace existing keys in range<context=\"ECS3D panel\"/>": ["Replace existing keys in range","Vorhandene Schlüssel im Bereich ersetzen","Reemplazar claves del intervalo","Remplacer les clés de la plage","範囲内のキーを置換","범위 내 키 교체","Заменить ключи в диапазоне","替换范围内已有关键帧"],
        "Apply saved analysis to range<context=\"ECS3D panel\"/>": ["Apply saved analysis to range","Gespeicherte Analyse im Bereich anwenden","Aplicar análisis guardado al intervalo","Appliquer l’analyse enregistrée à la plage","保存した解析を範囲に適用","저장된 분석을 범위에 적용","Применить сохранённый анализ к диапазону","在范围内应用已保存分析"],
        "Import external analysis …<context=\"ECS3D panel\"/>": ["Import external analysis …","Externe Analyse importieren …","Importar análisis externo…","Importer une analyse externe…","外部解析を読み込む…","외부 분석 가져오기…","Импорт анализа…","导入外部分析…"],
        "Mark keyframes in preview<context=\"ECS3D panel\"/>": ["Mark keyframes in preview","Keyframes in Vorschau markieren","Marcar claves en la vista previa","Marquer les clés dans l’aperçu","プレビューでキーをマーク","미리보기에 키 표시","Отметить ключи в просмотре","在预览中标记关键帧"],
        "Cancel<context=\"ECS3D panel\"/>": ["Cancel","Abbrechen","Cancelar","Annuler","キャンセル","취소","Отмена","取消"],
        "Rotation (°)<context=\"ECS3D panel\"/>": ["Rotation (°)","Rotation (°)","Rotación (°)","Rotation (°)","回転 (°)","회전 (°)","Поворот (°)","旋转 (°)"],
        "Height (px)<context=\"ECS3D panel\"/>": ["Height (px)","Höhe (px)","Altura (px)","Hauteur (px)","高さ (px)","높이 (px)","Высота (пикс.)","高度（像素）"],
        "Scale<context=\"ECS3D panel\"/>": ["Scale","Maßstab","Escala","Échelle","拡大率","배율","Масштаб","缩放"],
        "Perspective X<context=\"ECS3D panel\"/>": ["Perspective X","Perspektive X","Perspectiva X","Perspective X","遠近 X","원근 X","Перспектива X","透视 X"],
        "Perspective Y<context=\"ECS3D panel\"/>": ["Perspective Y","Perspektive Y","Perspectiva Y","Perspective Y","遠近 Y","원근 Y","Перспектива Y","透视 Y"],
        "Convergence (px)<context=\"ECS3D panel\"/>": ["Convergence (px)","Konvergenz (px)","Convergencia (px)","Convergence (px)","輻輳 (px)","수렴 (px)","Конвергенция (пикс.)","会聚（像素）"],
        "Red gain<context=\"ECS3D panel\"/>": ["Red gain","Rot Faktor","Ganancia roja","Gain rouge","赤ゲイン","빨강 게인","Усиление красного","红色增益"],
        "Green gain<context=\"ECS3D panel\"/>": ["Green gain","Grün Faktor","Ganancia verde","Gain vert","緑ゲイン","초록 게인","Усиление зелёного","绿色增益"],
        "Blue gain<context=\"ECS3D panel\"/>": ["Blue gain","Blau Faktor","Ganancia azul","Gain bleu","青ゲイン","파랑 게인","Усиление синего","蓝色增益"],
        "Red offset<context=\"ECS3D panel\"/>": ["Red offset","Rot Offset","Desplazamiento rojo","Décalage rouge","赤オフセット","빨강 오프셋","Смещение красного","红色偏移"],
        "Green offset<context=\"ECS3D panel\"/>": ["Green offset","Grün Offset","Desplazamiento verde","Décalage vert","緑オフセット","초록 오프셋","Смещение зелёного","绿色偏移"],
        "Blue offset<context=\"ECS3D panel\"/>": ["Blue offset","Blau Offset","Desplazamiento azul","Décalage bleu","青オフセット","파랑 오프셋","Смещение синего","蓝色偏移"],
        "Number required.<context=\"ECS3D panel\"/>": ["Number required.","Zahl erforderlich.","Se requiere un número.","Nombre requis.","数値が必要です。","숫자가 필요합니다.","Введите число.","请输入数字。"],
        "Select parameters.<context=\"ECS3D panel\"/>": ["Select parameters.","Parameter auswählen.","Selecciona parámetros.","Sélectionnez des paramètres.","パラメーターを選択してください。","매개변수를 선택하세요.","Выберите параметры.","请选择参数。"],
        "Cannot read file.<context=\"ECS3D panel\"/>": ["Cannot read file.","Datei nicht lesbar.","No se puede leer el archivo.","Fichier illisible.","ファイルを読み込めません。","파일을 읽을 수 없습니다.","Не удалось прочитать файл.","无法读取文件。"],
        "Invalid analysis.<context=\"ECS3D panel\"/>": ["Invalid analysis.","Ungültige Analyse.","Análisis no válido.","Analyse non valide.","解析が無効です。","분석이 유효하지 않습니다.","Некорректный анализ.","分析无效。"],
        "No project analysis<context=\"ECS3D panel\"/>": ["No project analysis","Keine Projektanalyse","Sin análisis del proyecto","Aucune analyse du projet","プロジェクト解析なし","프로젝트 분석 없음","Нет анализа проекта","无项目分析"],
        "Image cache cleared.<context=\"ECS3D panel\"/>": ["Image cache cleared.","Bildpuffer geleert.","Caché de imágenes vaciada.","Cache d’images vidé.","画像キャッシュを消去しました。","이미지 캐시를 비웠습니다.","Кэш изображений очищен.","已清空图像缓存。"],
        "Starting analysis…<context=\"ECS3D panel\"/>": ["Starting analysis…","Analyse startet …","Iniciando análisis…","Démarrage de l’analyse…","解析を開始中…","분석 시작 중…","Запуск анализа…","正在启动分析…"],
        "Playhead outside selection.<context=\"ECS3D panel\"/>": ["Playhead outside selection.","Abspielkopf außerhalb der Auswahl.","Cabezal fuera de la selección.","Tête de lecture hors sélection.","再生ヘッドが選択範囲外です。","재생 헤드가 선택 범위 밖에 있습니다.","Курсор вне выделения.","播放头在选区外。"],
        "No analysis on this layer.<context=\"ECS3D panel\"/>": ["No analysis on this layer.","Keine Analyse auf dieser Ebene.","Esta capa no tiene análisis.","Aucune analyse sur ce calque.","このレイヤーに解析はありません。","이 레이어에 분석이 없습니다.","На слое нет анализа.","此图层没有分析数据。"],
        "Project alignment points<context=\"ECS3D panel\"/>": ["Project alignment points","Justagepunkte im Projekt","Puntos de ajuste del proyecto","Points de réglage du projet","プロジェクトの調整点","프로젝트 조정점","Точки выравнивания проекта","项目校准点"],
        "Open two videos<context=\"ECS3D panel\"/>": ["Open two videos","Zwei Videos öffnen","Abrir dos vídeos","Ouvrir deux vidéos","動画を2本開く","동영상 두 개 열기","Открыть два видео","打开两个视频"],
        "Videos<context=\"ECS3D panel\"/>": ["Videos","Videos","Vídeos","Vidéos","動画","동영상","Видео","视频"],
        "Left video<context=\"ECS3D panel\"/>": ["Left video","Video links","Vídeo izquierdo","Vidéo gauche","左の動画","왼쪽 영상","Левое видео","左眼视频"],
        "Right video<context=\"ECS3D panel\"/>": ["Right video","Video rechts","Vídeo derecho","Vidéo droite","右の動画","오른쪽 영상","Правое видео","右眼视频"],
        "Same event in both sources (first frame = 0)<context=\"ECS3D panel\"/>": ["Same event in both sources (first frame = 0)","Gleiches Ereignis in beiden Quellen (ab Frame 0)","Mismo evento en ambas fuentes (desde 0)","Même événement dans les deux sources (dès 0)","両素材の同じ瞬間（先頭は0）","두 원본의 같은 순간 (첫 프레임 0)","Одно событие в обоих видео (с кадра 0)","两段素材中的同一事件（从第0帧开始）"],
        "Left frame<context=\"ECS3D panel\"/>": ["Left frame","Frame links","Fotograma izquierdo","Image gauche","左フレーム","왼쪽 프레임","Левый кадр","左帧"],
        "Right frame<context=\"ECS3D panel\"/>": ["Right frame","Frame rechts","Fotograma derecho","Image droite","右フレーム","오른쪽 프레임","Правый кадр","右帧"],
        "Search radius in frames<context=\"ECS3D panel\"/>": ["Search radius in frames","Suchradius in Frames","Radio en fotogramas","Rayon en images","探索半径（フレーム）","검색 반경 (프레임)","Радиус поиска в кадрах","搜索半径（帧）"],
        "Compare motion at playhead<context=\"ECS3D panel\"/>": ["Compare motion at playhead","Bewegung am Abspielkopf vergleichen","Comparar movimiento en el cursor","Comparer le mouvement au curseur","再生ヘッド付近の動きを比較","재생 위치의 움직임 비교","Сравнить движение у курсора","比较播放头附近的运动"],
        "Create synced copy from sources<context=\"ECS3D panel\"/>": ["Create synced copy from sources","Synchronisierte Kopie aus Quellen erstellen","Crear copia sincronizada de las fuentes","Créer une copie synchronisée des sources","素材から同期コピーを作成","원본에서 동기화 사본 만들기","Создать синхронную копию исходников","从源视频创建同步副本"],
        "Match video size, pixel aspect and frame rate<context=\"ECS3D panel\"/>": ["Match video size, pixel aspect and frame rate","Passende Videoformate erforderlich","Iguala tamaño, aspecto de píxel y frecuencia","Vérifier taille, pixels et cadence","サイズ、ピクセル比、フレームレートを揃えてください","크기, 픽셀 비율, 프레임률을 맞추세요","Проверьте размер, формат пикселя и частоту кадров","请匹配尺寸、像素比例和帧率"],
        "Check frame range<context=\"ECS3D panel\"/>": ["Check frame range","Framebereich prüfen","Revisa el intervalo","Vérifier la plage","範囲を確認してください","범위를 확인하세요","Проверьте диапазон кадров","检查帧范围"],
        "Ambiguous motion. Try another moment.<context=\"ECS3D panel\"/>": ["Ambiguous motion. Try another moment.","Keine eindeutige Bewegung","Movimiento ambiguo. Prueba otro instante.","Mouvement ambigu. Essayer un autre instant.","動きが不明確です。別の時点を選択してください。","움직임이 불분명합니다. 다른 시점을 선택하세요.","Движение неоднозначно. Выберите другой момент.","运动不明确，请换一个时间点。"]
    };
    // END generated i18x
    var language=panel.add("dropdownlist",undefined,["Auto"].concat(locales),{name:"panelLanguage"});
    var preference="Auto";
    try {
        if (app.settings.haveSetting("ECS3D","language")) preference=app.settings.getSetting("ECS3D","language");
    } catch (ignored) {}
    language.selection=locales.indexOf(preference)+1;
    // ScriptUI source labels stay stable when translators revise German wording.
    var bindings=[];
    var byGerman={
        "Zwei Videos öffnen": "Open two videos<context=\"ECS3D panel\"/>",
        "Videos": "Videos<context=\"ECS3D panel\"/>",
        "Video links": "Left video<context=\"ECS3D panel\"/>",
        "Video rechts": "Right video<context=\"ECS3D panel\"/>",
        "Gleiches Ereignis in beiden Quellen (ab Frame 0)": "Same event in both sources (first frame = 0)<context=\"ECS3D panel\"/>",
        "Frame links": "Left frame<context=\"ECS3D panel\"/>",
        "Frame rechts": "Right frame<context=\"ECS3D panel\"/>",
        "Suchradius in Frames": "Search radius in frames<context=\"ECS3D panel\"/>",
        "Bewegung am Abspielkopf vergleichen": "Compare motion at playhead<context=\"ECS3D panel\"/>",
        "Synchronisierte Kopie aus Quellen erstellen": "Create synced copy from sources<context=\"ECS3D panel\"/>",
        "Passende Videoformate erforderlich": "Match video size, pixel aspect and frame rate<context=\"ECS3D panel\"/>",
        "Framebereich prüfen": "Check frame range<context=\"ECS3D panel\"/>",
        "Keine eindeutige Bewegung": "Ambiguous motion. Try another moment.<context=\"ECS3D panel\"/>",
        "Rust/WASM-Analyse verwenden": "Use Rust/WASM analysis<context=\"ECS3D panel\"/>",
        "Im Bild bearbeiten": "Edit in image<context=\"ECS3D panel\"/>",
        "Bildpunkte in die Felder übernehmen": "Read image points<context=\"ECS3D panel\"/>",
        "Kompaktansicht": "Compact view<context=\"ECS3D panel\"/>",
        "Zeitbereich der Komposition": "Composition range<context=\"ECS3D panel\"/>",
        "Arbeitsbereich": "Work area<context=\"ECS3D panel\"/>",
        "Eigene Sekunden": "Custom seconds<context=\"ECS3D panel\"/>",
        "Gesamte Analyse": "Entire analysis<context=\"ECS3D panel\"/>",
        "Von": "From<context=\"ECS3D panel\"/>",
        "Bis (exkl.)": "End (exclusive)<context=\"ECS3D panel\"/>",
        "Adaptive Vorschau": "Adaptive preview<context=\"ECS3D panel\"/>",
        "Rechte Ebene einrichten": "Set up right layer<context=\"ECS3D panel\"/>",
        "Werte am Abspielkopf lesen": "Read at playhead<context=\"ECS3D panel\"/>",
        "Anaglyph Rot/Cyan": "Red/cyan anaglyph<context=\"ECS3D panel\"/>",
        "Überlagerung": "Overlay<context=\"ECS3D panel\"/>",
        "Differenz": "Difference<context=\"ECS3D panel\"/>",
        "Links": "Left<context=\"ECS3D panel\"/>",
        "Rechts": "Right<context=\"ECS3D panel\"/>",
        "Zeilenweise": "Rows<context=\"ECS3D panel\"/>",
        "Spaltenweise": "Columns<context=\"ECS3D panel\"/>",
        "Augen tauschen": "Swap eyes<context=\"ECS3D panel\"/>",
        "Stereo-Vorschau": "Stereo preview<context=\"ECS3D panel\"/>",
        "Original / Korrektur umschalten": "Original / corrected<context=\"ECS3D panel\"/>",
        "Original aktiv · Korrektur einschalten": "Original active · enable correction<context=\"ECS3D panel\"/>",
        "Ausgabe-Komposition für gewählte Ansicht erstellen": "Create output composition<context=\"ECS3D panel\"/>",
        "Editierbare Keyframes in der Vorschau": "Editable preview keyframes<context=\"ECS3D panel\"/>",
        "Voriger Keyframe": "Previous keyframe<context=\"ECS3D panel\"/>",
        "Nächster Keyframe": "Next keyframe<context=\"ECS3D panel\"/>",
        "Regler beim Verschieben des Abspielkopfs aktualisieren": "Follow playhead<context=\"ECS3D panel\"/>",
        "Geometrie": "Geometry<context=\"ECS3D panel\"/>",
        "Konvergenz": "Convergence<context=\"ECS3D panel\"/>",
        "Farbe": "Color<context=\"ECS3D panel\"/>",
        "Analyse": "Analysis<context=\"ECS3D panel\"/>",
        "Punkte": "Points<context=\"ECS3D panel\"/>",
        "Unverändert / manuell": "Manual<context=\"ECS3D panel\"/>",
        "Automatisch": "Automatic<context=\"ECS3D panel\"/>",
        "Vordergrund auf Nullebene": "Foreground at screen depth<context=\"ECS3D panel\"/>",
        "Motiv auf Nullebene": "Subject at screen depth<context=\"ECS3D panel\"/>",
        "Vor der Leinwand (%)": "Front (%)<context=\"ECS3D panel\"/>",
        "Dahinter (%)": "Behind (%)<context=\"ECS3D panel\"/>",
        "Gewicht vorn (%)": "Front weight (%)<context=\"ECS3D panel\"/>",
        "Glättung (s)": "Smoothing (s)<context=\"ECS3D panel\"/>",
        "Motiv X (%)": "Subject X (%)<context=\"ECS3D panel\"/>",
        "Motivpunkt anlegen": "Add subject point<context=\"ECS3D panel\"/>",
        "Floating Window automatisch setzen": "Automatic floating window<context=\"ECS3D panel\"/>",
        "Farbglättung (s)": "Color smoothing (s)<context=\"ECS3D panel\"/>",
        "Paar": "Pair<context=\"ECS3D panel\"/>",
        "Paar anzeigen": "Show pair<context=\"ECS3D panel\"/>",
        "Paar übernehmen": "Save pair<context=\"ECS3D panel\"/>",
        "Geometrie an diesem Justagepunkt neu optimieren": "Refit geometry at this point<context=\"ECS3D panel\"/>",
        "Intervall (Sekunden)": "Interval (s)<context=\"ECS3D panel\"/>",
        "Zweistufige Suche (80 und 160 Pixel breit)": "Two-stage search (80 and 160 px)<context=\"ECS3D panel\"/>",
        "Einfachere Geometrie anhand von Kontrollpunkten bevorzugen": "Prefer simpler geometry using validation points<context=\"ECS3D panel\"/>",
        "Szenenschnitte und starke Bildänderungen prüfen": "Detect cuts and large changes<context=\"ECS3D panel\"/>",
        "Bildproben puffern": "Cache samples<context=\"ECS3D panel\"/>",
        "Puffer leeren": "Clear cache<context=\"ECS3D panel\"/>",
        "Fehler (px)": "Error (px)<context=\"ECS3D panel\"/>",
        "Geometrie glätten (Sekunden)": "Geometry smoothing (s)<context=\"ECS3D panel\"/>",
        "Lokalen Stereoabgleich anwenden": "Apply local stereo matching<context=\"ECS3D panel\"/>",
        "Arbeitsbereich analysieren und Keyframes setzen": "Analyze work area and set keyframes<context=\"ECS3D panel\"/>",
        "Automatische Geometrie wiederherstellen": "Restore automatic geometry<context=\"ECS3D panel\"/>",
        "Objektivkorrektur für beide Augen einrichten": "Set up lens correction for both eyes<context=\"ECS3D panel\"/>",
        "Bildränder nach Analyse und Wiederherstellung beschneiden": "Crop after analysis and restore<context=\"ECS3D panel\"/>",
        "Gemeinsamen Bildbeschnitt berechnen": "Calculate common crop<context=\"ECS3D panel\"/>",
        "Automatische Farbe wiederherstellen": "Restore automatic color<context=\"ECS3D panel\"/>",
        "Freie Maske für lokalen Abgleich bearbeiten": "Edit local matching mask<context=\"ECS3D panel\"/>",
        "Live-Justage (Keyframe beim Ändern setzen)": "Live adjustment (set keyframes)<context=\"ECS3D panel\"/>",
        "Nur dieses Einzelbild korrigieren": "Correct this frame only<context=\"ECS3D panel\"/>",
        "Markierte Werte als Justagepunkt setzen": "Key selected values<context=\"ECS3D panel\"/>",
        "Vorhandene Schlüssel im Bereich ersetzen": "Replace existing keys in range<context=\"ECS3D panel\"/>",
        "Gespeicherte Analyse im Bereich anwenden": "Apply saved analysis to range<context=\"ECS3D panel\"/>",
        "Externe Analyse importieren …": "Import external analysis …<context=\"ECS3D panel\"/>",
        "Keyframes in Vorschau markieren": "Mark keyframes in preview<context=\"ECS3D panel\"/>",
        "Abbrechen": "Cancel<context=\"ECS3D panel\"/>",
        "Rotation (°)": "Rotation (°)<context=\"ECS3D panel\"/>",
        "Höhe (px)": "Height (px)<context=\"ECS3D panel\"/>",
        "Maßstab": "Scale<context=\"ECS3D panel\"/>",
        "Perspektive X": "Perspective X<context=\"ECS3D panel\"/>",
        "Perspektive Y": "Perspective Y<context=\"ECS3D panel\"/>",
        "Konvergenz (px)": "Convergence (px)<context=\"ECS3D panel\"/>",
        "Rot Faktor": "Red gain<context=\"ECS3D panel\"/>",
        "Grün Faktor": "Green gain<context=\"ECS3D panel\"/>",
        "Blau Faktor": "Blue gain<context=\"ECS3D panel\"/>",
        "Rot Offset": "Red offset<context=\"ECS3D panel\"/>",
        "Grün Offset": "Green offset<context=\"ECS3D panel\"/>",
        "Blau Offset": "Blue offset<context=\"ECS3D panel\"/>",
        "Zahl erforderlich.": "Number required.<context=\"ECS3D panel\"/>",
        "Parameter auswählen.": "Select parameters.<context=\"ECS3D panel\"/>",
        "Datei nicht lesbar.": "Cannot read file.<context=\"ECS3D panel\"/>",
        "Ungültige Analyse.": "Invalid analysis.<context=\"ECS3D panel\"/>",
        "Keine Projektanalyse": "No project analysis<context=\"ECS3D panel\"/>",
        "Bildpuffer geleert.": "Image cache cleared.<context=\"ECS3D panel\"/>",
        "Analyse startet …": "Starting analysis…<context=\"ECS3D panel\"/>",
        "Abspielkopf außerhalb der Auswahl.": "Playhead outside selection.<context=\"ECS3D panel\"/>",
        "Keine Analyse auf dieser Ebene.": "No analysis on this layer.<context=\"ECS3D panel\"/>",
        "Justagepunkte im Projekt": "Project alignment points<context=\"ECS3D panel\"/>"
    };
    function _Translate(text) {
        var key=byGerman[text];
        if (!key || !catalog[key]) return text;
        var index=language.selection ? language.selection.index-1 : -1;
        if (index<0) {
            var host=String(app.isoLanguage || $.locale || "en").slice(0,2).toLowerCase();
            for (var i=0;i<locales.length;i++) if (locales[i].slice(0,2)===host) index=i;
        }
        return catalog[key][Math.max(0,index)];
    }
    function _BindLabels(widget) {
        if (widget===language || widget===compare) return;
        if (byGerman[widget.text]) bindings.push({widget:widget,text:widget.text});
        var children=widget.type==="dropdownlist" ? widget.items : widget.children;
        if (children) for (var i=0;i<children.length;i++) _BindLabels(children[i]);
    }
    function _Language() {
        for (var i=0;i<bindings.length;i++) bindings[i].widget.text=_Translate(bindings[i].text);
        compare.text=_Translate(compareOriginal ? "Original aktiv · Korrektur einschalten" : "Original / Korrektur umschalten");
        panel.layout.layout(true);
    }
    language.onChange=function () {
        _Language();
        try { app.settings.saveSetting("ECS3D","language",language.selection.text); } catch (ignored) {}
    };
    var compareOriginal=false;
    var compact = panel.add("checkbox",undefined,"Kompaktansicht");
    var area = panel.add("panel", undefined, "Zeitbereich der Komposition");
    area.orientation = "row";
    var scope = area.add("dropdownlist", undefined, ["Arbeitsbereich", "Eigene Sekunden", "Gesamte Analyse"]);
    scope.selection = 0;
    var times = area.add("group");
    times.add("statictext", undefined, "Von");
    var from = times.add("edittext", undefined, "0");
    from.characters = 7;
    times.add("statictext", undefined, "Bis (exkl.)");
    var to = times.add("edittext", undefined, "5");
    to.characters = 7;
    times.enabled = false;
    scope.onChange = function () { times.enabled = scope.selection.index === 1; };
    var setupRow = panel.add("group");
    var fastPreview=setupRow.add("button",undefined,"Adaptive Vorschau");
    fastPreview.onClick=_Run(function () {
        app.run("view.fastPreviews.adaptive",{});
        return "Adaptive Vorschau in EffectCraft gewählt.";
    });
    var setup = setupRow.add("button", undefined, "Rechte Ebene einrichten");
    var read = setupRow.add("button", undefined, "Werte am Abspielkopf lesen");
    var previewRow = panel.add("group");
    var view = previewRow.add("dropdownlist", undefined, ["Anaglyph Rot/Cyan", "Überlagerung", "Differenz",
        "Links", "Rechts", "Zeilenweise", "Spaltenweise", "Side-by-Side Full", "Top-and-Bottom Full",
        "Side-by-Side Half", "Top-and-Bottom Half"], {name:"stereoView"});
    view.selection = 0;
    var swap = previewRow.add("checkbox", undefined, "Augen tauschen");
    var openPreview = previewRow.add("button", undefined, "Stereo-Vorschau");
    var updatingView = false;
    function _OriginalView(comp) {
        if (comp.name === "CHD Anaglyph") return 0;
        if (comp.name === "CHD Overlay 50%") return 1;
        return -1;
    }
    function _ViewLayer(comp) {
        for (var i=1;i<=comp.numLayers;i++) {
            if (comp.layer(i).comment === "ECS3D.view.layer.v1") return comp.layer(i);
        }
        return null;
    }
    function _Preview() {
        if (updatingView) return status.text;
        var target = AlignmentTarget(), source = target.layer.containingComp, active = target.comp;
        if (source.width !== 2*target.layer.width || source.height !== target.layer.height ||
            target.layer.name !== "Right") throw new Error("Side-by-Side Full mit rechter Ebene Right erforderlich.");
        var time = active.time, start = active.workAreaStart, duration = active.workAreaDuration;
        var original = _OriginalView(active);
        var preview = original >= 0 ? active : null, created = false, added = null;
        for (var i=1;!preview && i<=app.project.numItems;i++) {
            var item = app.project.item(i);
            if (item.comment === "ECS3D.preview.v1" && item.numLayers && item.layer(1).source.id === source.id) {
                preview = item;
                break;
            }
        }
        app.beginUndoGroup("ECS3D Stereo-Vorschau");
        try {
            if (!preview) {
                preview = app.project.items.addComp(source.name+" · Vorschau",source.width/2,source.height,
                    source.pixelAspect,source.duration,1/source.frameDuration);
                created = true;
                preview.comment = "ECS3D.preview.v1";
            }
            var layer = original >= 0 ? _ViewLayer(preview) : (created ? null : preview.layer(1));
            if (!layer) {
                layer = added = preview.layers.add(source);
                layer.name = "ECS3D Stereo-Vorschau";
                layer.comment = "ECS3D.view.layer.v1";
                if (original >= 0 && layer.hasAudio) layer.audioEnabled = false;
                layer.property("ADBE Transform Group").property("ADBE Position").setValue([source.width/2,source.height/2]);
                layer.property("ADBE Effect Parade").addProperty("ECS3D Preview");
            }
            var effect = layer.property("ADBE Effect Parade").property("ECS3D Preview");
            if (!effect) throw new Error("ECS3D Preview fehlt. µGulp-Einrichtung aktualisieren.");
            effect.property(1).setValue(view.selection.index+1);
            effect.property(2).setValue(swap.value ? 1 : 0);
            if (original >= 0) layer.enabled = view.selection.index !== original || swap.value;
            if (active.id !== preview.id) {
                preview.workAreaStart = 0;
                preview.workAreaDuration = duration;
                preview.workAreaStart = start;
                preview.openInViewer();
                preview.time = time;
            }
        } catch (error) {
            if (created) preview.remove();
            else if (added) added.remove();
            throw error;
        } finally { app.endUndoGroup(); }
        read.onClick();
        if (!AlignmentTarget().needsSetup) _RevealKeys();
        return preview.name+" · "+view.selection.text;
    }
    openPreview.onClick = swap.onClick = view.onChange = _Run(_Preview);
    var compare=panel.add("button",undefined,"Original / Korrektur umschalten");
    compare.helpTip="Schaltet die ECS3D-Effekte im gesamten Stereopaar um. Vor dem Export zur Korrektur zurückschalten.";
    compare.onClick=_Run(function () {
        var target=AlignmentTarget(), stereo=target.layer.containingComp;
        var prefix="ECS3D.bypass=", lines=(stereo.comment || "").split("\n"), record=-1;
        for (var i=0;i<lines.length;i++) if (lines[i].indexOf(prefix)===0) record=i;
        var restore=record>=0, saved=restore ? JSON.parse(lines[record].slice(prefix.length)) : [];
        var changes=[];
        for (var j=1;j<=stereo.numLayers;j++) {
            var layer=stereo.layer(j), effects=layer.property("ADBE Effect Parade");
            if (!effects) continue;
            for (var k=1;k<=effects.numProperties;k++) {
                var effect=effects.property(k), name=effect.name;
                var identity=layer.id+"/"+name;
                if (restore) {
                    if (saved.indexOf(identity)>=0) changes.push(effect);
                } else if (effect.enabled && (name==="ECS3D Align" || name==="ECS3D Local Match" ||
                    name==="ECS3D Lens" || name==="ECS3D Window Left" || name==="ECS3D Window Right" ||
                    (layer.comment==="ECS3D.crop.v1" && name==="ECS3D Preview") ||
                    (layer.id===target.layer.id && (name==="Corner Pin" || name==="Channel Mixer") &&
                     effect.property(1).expression.indexOf("ECS3D ")>=0))) {
                    saved.push(identity);
                    changes.push(effect);
                }
            }
        }
        if (!restore && !changes.length) return "Keine aktive ECS3D-Korrektur gefunden.";
        app.beginUndoGroup("ECS3D Original / Korrektur");
        var changed=0;
        try {
            for (;changed<changes.length;changed++) changes[changed].enabled=restore;
            if (restore) lines.splice(record,1);
            else lines.push(prefix+JSON.stringify(saved));
            stereo.comment=lines.join("\n");
        } catch (error) {
            while (changed>0) changes[--changed].enabled=!restore;
            throw error;
        } finally { app.endUndoGroup(); }
        compareOriginal=!restore;
        compare.text=_Translate(restore ? "Original / Korrektur umschalten" : "Original aktiv · Korrektur einschalten");
        return restore ? "Korrektur aktiv." : "Original aktiv, auch für die Ausgabe.";
    });
    var outputButton = panel.add("button",undefined,"Ausgabe-Komposition für gewählte Ansicht erstellen");
    outputButton.onClick = _Run(function () {
        var target=AlignmentTarget(), source=target.layer.containingComp, mode=view.selection.index;
        var w=source.width/2, h=source.height, packed=mode>=7, horizontal=mode===7 || mode===9;
        if (w!==target.layer.width || h!==target.layer.height)
            throw new Error("Die Ausgabe benötigt Side-by-Side Full als Quelle.");
        var width=mode===7 ? 2*w : w, height=mode===8 ? 2*h : h;
        var created=[];
        function composition(name,x,y) {
            var item=app.project.items.addComp(name,x,y,source.pixelAspect,source.duration,1/source.frameDuration);
            created.push(item);
            return item;
        }
        function positionLayer(layer,x,y) {
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([x,y]);
        }
        app.beginUndoGroup("ECS3D Ausgabe");
        try {
            var name=source.name+" · "+view.selection.text+(swap.value ? " (R/L)" : "");
            var output=composition(name,width,height);
            if (packed) {
                for (var i=0;i<2;i++) {
                    var right=swap.value ? i===0 : i===1;
                    var eye=composition(name+(right ? " R" : " L"),w,h);
                    positionLayer(eye.layers.add(source),right ? 0 : w,h/2);
                    var layer=output.layers.add(eye);
                    if (i && layer.hasAudio) layer.audioEnabled=false;
                    layer.property("ADBE Transform Group").property("ADBE Scale").setValue(
                        [mode===9 ? 50 : 100,mode===10 ? 50 : 100]);
                    positionLayer(layer,horizontal ? width*(i+0.5)/2 : width/2,
                        horizontal ? height/2 : height*(i+0.5)/2);
                }
            } else {
                var stereo=output.layers.add(source);
                positionLayer(stereo,w,h/2);
                var display=stereo.property("ADBE Effect Parade").addProperty("ECS3D Preview");
                display.property(1).setValue(mode+1);
                display.property(2).setValue(swap.value ? 1 : 0);
            }
            output.workAreaDuration=target.comp.workAreaDuration;
            output.workAreaStart=target.comp.workAreaStart;
            return "Ausgabe im Projekt: "+output.name+" ("+width+" × "+height+")";
        } catch (error) {
            for (var j=0;j<created.length;j++) created[j].remove();
            throw error;
        } finally { app.endUndoGroup(); }
    });
    var navigation = panel.add("group");
    var curvesButton = panel.add("button",undefined,"Editierbare Keyframes in der Vorschau");
    curvesButton.onClick = _Run(ShowStereoCurves);
    var firstKey = navigation.add("button", undefined, "|<");
    firstKey.helpTip = "Erster Stereo-Keyframe";
    firstKey.preferredSize.width = 34;
    var previous = navigation.add("button", undefined, "Voriger Keyframe");
    var next = navigation.add("button", undefined, "Nächster Keyframe");
    var lastKey = navigation.add("button", undefined, ">|");
    lastKey.helpTip = "Letzter Stereo-Keyframe";
    lastKey.preferredSize.width = 34;
    var position = navigation.add("statictext", undefined, "");
    position.preferredSize.width = 130;
    var follow = panel.add("checkbox",undefined,"Regler beim Verschieben des Abspielkopfs aktualisieren");
    var followName = "ecs3dFollow"+Date.now(), followTask = null;
    function _StopFollowing() {
        if (followTask !== null) app.cancelTask(followTask);
        followTask = null;
        delete $.global[followName];
    }
    function _FollowFrame() {
        followTask = null;
        if (!follow.value) return;
        var comp = app.project.activeItem;
        if (!job && comp && comp.layers && (comp.id !== displayedComp ||
            Math.round(comp.time/comp.frameDuration) !== displayedFrame)) {
            read.onClick();
        }
        followTask = app.scheduleTask("$.global."+followName+"()",250,false);
    }
    follow.onClick = function () {
        _StopFollowing();
        if (follow.value) {
            $.global[followName] = _FollowFrame;
            _FollowFrame();
        }
    };
    var tabs = panel.add("tabbedpanel");
    tabs.alignChildren = ["fill", "top"];
    var syncTab=tabs.add("tab",undefined,"Videos");
    syncTab.margins=[10,40,10,10];
    syncTab.orientation="column";
    syncTab.alignChildren=["fill","top"];
    var openPair=syncTab.add("button",undefined,"Zwei Videos öffnen");
    syncTab.add("statictext",undefined,"Gleiches Ereignis in beiden Quellen (ab Frame 0)");
    function _FrameField(label,initial) {
        var row=syncTab.add("group");
        row.add("statictext",undefined,label);
        var field=row.add("edittext",undefined,String(initial));
        field.characters=9;
        return field;
    }
    var leftFrame=_FrameField("Frame links",0);
    var rightFrame=_FrameField("Frame rechts",0);
    var radiusField=_FrameField("Suchradius in Frames",24);
    radiusField.helpTip="1–240";
    var findOffset=syncTab.add("button",undefined,"Bewegung am Abspielkopf vergleichen");
    var applyOffset=syncTab.add("button",undefined,"Synchronisierte Kopie aus Quellen erstellen");
    var syncInfo=syncTab.add("statictext",undefined,"");
    var syncOwner=null;
    leftFrame.onChanging=rightFrame.onChanging=function () { syncInfo.text=""; };
    function _SourceFrame(field) {
        var frame=_Number(field.text);
        if (frame<0 || frame!==Math.round(frame)) throw Error("Framebereich prüfen");
        return frame;
    }
    function _ShowPair(comp,offset) {
        syncOwner=comp.id;
        data=null;
        leftFrame.text=String(Math.max(0,-offset));
        rightFrame.text=String(Math.max(0,offset));
        syncInfo.text="R − L = "+offset+" fr  ("+(1000*offset*comp.frameDuration).toFixed(2)+" ms)";
        read.onClick();
        return comp.name;
    }
    openPair.onClick=_Run(function () {
        var leftFile=File.openDialog(_Translate("Video links"));
        if (!leftFile) return status.text;
        var rightFile=File.openDialog(_Translate("Video rechts"));
        if (!rightFile) return status.text;
        var left=null,right=null,comp=null;
        app.beginUndoGroup("ECS3D Import");
        try {
            left=app.project.importFile(new ImportOptions(leftFile));
            right=app.project.importFile(new ImportOptions(rightFile));
            comp=CreateStereoPair(left,right,0);
        } catch (error) {
            if (right) right.remove();
            if (left) left.remove();
            throw error;
        } finally {
            app.endUndoGroup();
        }
        return _ShowPair(comp,0);
    });
    function _SyncSources() {
        var target=AlignmentTarget(), stereo=target.layer.containingComp;
        var left=stereo.layer("Left"), right=stereo.layer("Right");
        if (!left || !right || !left.source || !right.source) throw Error("Passende Videoformate erforderlich");
        var a=_SourceFrame(leftFrame), b=_SourceFrame(rightFrame);
        var timing=StereoTiming(left.source,right.source,b-a);
        if (a>=timing.left+timing.frames) throw Error("Framebereich prüfen");
        return {left:left.source,right:right.source,offset:b-a,
            center:Math.round((target.comp.time-left.startTime)*timing.fps)};
    }
    findOffset.onClick=_Run(function () {
        syncInfo.text="";
        var pair=_SyncSources(), radius=_SourceFrame(radiusField);
        if (radius<1 || radius>240) throw Error("Framebereich prüfen");
        var offset=FindStereoOffset(pair.left,pair.right,pair.center,pair.offset,radius);
        leftFrame.text=String(Math.max(0,-offset));
        rightFrame.text=String(Math.max(0,offset));
        syncInfo.text="R − L = "+offset+" fr  ("+(1000*offset/pair.left.frameRate).toFixed(2)+" ms)";
        return syncInfo.text;
    });
    applyOffset.onClick=_Run(function () {
        var pair=_SyncSources();
        app.beginUndoGroup("ECS3D Sync");
        var comp;
        try { comp=CreateStereoPair(pair.left,pair.right,pair.offset); }
        finally { app.endUndoGroup(); }
        return _ShowPair(comp,pair.offset);
    });
    var geometry = tabs.add("tab", undefined, "Geometrie");
    var depthTab = tabs.add("tab", undefined, "Konvergenz");
    var color = tabs.add("tab", undefined, "Farbe");
    var analysis = tabs.add("tab", undefined, "Analyse");
    var diagnostics = tabs.add("tab",undefined,"Punkte");
    diagnostics.margins=[10,40,10,10];
    diagnostics.orientation="column";
    diagnostics.alignChildren=["fill","top"];
    // EffectCraft lays out tab contents from the top of the tab strip.
    geometry.margins = color.margins = analysis.margins = [10, 40, 10, 10];
    geometry.orientation = color.orientation = analysis.orientation = "column";
    geometry.spacing = color.spacing = 4;
    analysis.alignChildren = ["fill", "top"];
    depthTab.margins = [10,40,10,10];
    depthTab.orientation = "column";
    depthTab.alignChildren = ["fill","top"];
    depthTab.spacing = 4;
    var depthMode = depthTab.add("dropdownlist",undefined,
        ["Unverändert / manuell","Automatisch","Vordergrund auf Nullebene","Motiv auf Nullebene"]);
    depthMode.selection = 1;
    function _Input(row,label,value) {
        row.add("statictext",undefined,label);
        var field=row.add("edittext",undefined,String(value));
        field.characters=5;
        return field;
    }
    var budget=depthTab.add("group");
    var front=_Input(budget,"Vor der Leinwand (%)",1);
    var back=_Input(budget,"Dahinter (%)",2);
    var timing=depthTab.add("group");
    var weight=_Input(timing,"Gewicht vorn (%)",50);
    var smooth=_Input(timing,"Glättung (s)",2);
    var subject=depthTab.add("group");
    var focusX=_Input(subject,"Motiv X (%)",50);
    var focusY=_Input(subject,"Y (%)",50);
    var mark=subject.add("button",undefined,"Motivpunkt anlegen");
    mark.helpTip="ECS3D Focus auf Left anlegen. Der animierbare Bildpunkt hat Vorrang vor X und Y.";
    var floating=depthTab.add("checkbox",undefined,"Floating Window automatisch setzen");
    floating.helpTip="Zum Entfernen im Bereich erneut mit Ersetzen und ausgeschalteter Option analysieren.";
    var colorSettings=color.add("group");
    var colorSmooth=_Input(colorSettings,"Farbglättung (s)",2);
    colorSmooth.helpTip="0 deaktiviert die zeitliche Glättung. Faktoren steuern den Kontrast, Offsets die Helligkeit.";
    var histogram=depthTab.add("statictext",undefined,"Tiefenverteilung nach der Analyse");
    var warning=depthTab.add("statictext",undefined," ");
    function _Bound(field,max) {
        var value=_Number(field.text);
        if (value<0 || value>max) throw new Error("Wert außerhalb 0 bis "+max);
        return value;
    }
    function _DepthOptions() {
        return {mode:depthMode.selection.index,front:_Bound(front,100),back:_Bound(back,100),
            weight:_Bound(weight,100),smooth:_Bound(smooth,3600),x:_Bound(focusX,100),y:_Bound(focusY,100),
            geometrySmooth:_Bound(geometrySmooth,3600),tolerance:_Bound(tolerance,100),validateGeometry:validateGeometry.value,
            wasm:wasmAnalysis.value,fine:fine.value,adaptive:adaptive.value,window:floating.value,colorSmooth:_Bound(colorSmooth,3600)};
    }
    mark.onClick=_Run(function () {
        var left=AlignmentTarget().layer.containingComp.layer("Left");
        var effects=left.property("ADBE Effect Parade");
        if (!effects.property("ECS3D Focus")) {
            var point=effects.addProperty("Point Control");
            point.name="ECS3D Focus";
            point.property(1).setValue([left.width*_Bound(focusX,100)/100,left.height*_Bound(focusY,100)/100]);
        }
        depthMode.selection=3;
        return "Motiv auf Left unter ECS3D Focus positionieren.";
    });
    function _DisplayDepth(saved,time) {
        histogram.text="Tiefenverteilung nach der Analyse";
        warning.text=" ";
        if (!saved || !saved.depthOptions || !saved.quality) return;
        var nearest=0;
        for (var i=1;i<saved.keys.length;i++)
            if (Math.abs(saved.keys[i][0]-time)<Math.abs(saved.keys[nearest][0]-time)) nearest=i;
        var d=saved.quality[nearest].depth, bars="", peak=Math.max.apply(null,d.bins);
        for (var i=0;i<d.bins.length;i++) {
            if (i===8) bars+="│";
            bars+="·▁▂▃▄▅▆▇█".charAt(Math.ceil(8*d.bins[i]/peak));
        }
        histogram.text=d.front.toFixed(2)+" %   "+bars+"   "+d.back.toFixed(2)+" %";
        histogram.helpTip="Nah/Fern (5.–95. Perzentil), Messung bei "+saved.keys[nearest][0].toFixed(2)+" s. Mitte = Leinwand.";
        warning.text=(d.exceeded ? "Tiefenbudget überschritten. " : "")+
            (d.edge ? "Mögliche Fensterverletzung. " : "")+
            (saved.depthOptions.window ? "Maske "+d.mask.toFixed(2)+" %" : "");
    }
    var diagnosticLabel=diagnostics.add("statictext",undefined,"Messpunkt auswählen");
    var map=diagnostics.add("panel");
    map.preferredSize=[380,144];
    var chart=diagnostics.add("panel");
    chart.preferredSize=[380,54];
    var validationLabel=diagnostics.add("statictext",undefined,"");
    var pointRow=diagnostics.add("group");
    var pointIndex=_Input(pointRow,"Paar",1);
    var loadPoint=pointRow.add("button",undefined,"Paar anzeigen");
    var overlayPoint=pointRow.add("button",undefined,"Im Bild bearbeiten");
    var coordinates=diagnostics.add("group");
    var coordinatesFields=["L x","L y","R x","R y"].map(function(label){return _Input(coordinates,label,0);});
    var updatePoint=diagnostics.add("button",undefined,"Paar übernehmen");
    var readOverlay=diagnostics.add("button",undefined,"Bildpunkte in die Felder übernehmen");
    var refit=diagnostics.add("button",undefined,"Geometrie an diesem Justagepunkt neu optimieren");
    var graph=null;
    function _Measurement() {
        var target=AlignmentTarget(), saved=ProjectAnalysis(target.layer);
        var time=target.comp.time-target.layer.startTime;
        if (saved && saved.quality) for (var i=0;i<saved.keys.length;i++) {
            if (Math.abs(saved.keys[i][0]-time)>target.comp.frameDuration/3) continue;
            var q=saved.quality[i];
            if (!q.references || !q.references.length) break;
            var key=[time];
            for (var j=1;j<=12;j++) key.push(target.property(j).valueAtTime(target.comp.time,true));
            return {target:target,saved:saved,index:i,q:q,key:key,w:target.layer.width,h:target.layer.height};
        }
        throw new Error("Einen analysierten Justagepunkt mit gespeicherten Referenzen wählen.");
    }
    function _ReferencePoints(g) {
        return g.q.references.map(function(r){return {leftX:r[0],target:r[1],x:r[2],y:r[3]};});
    }
    function _RefreshGraph() {
        if (graph && graph.saved.depthOptions) {
            graph.q.depth=DepthAt(_ReferencePoints(graph),graph.key,graph.w,graph.saved.depthOptions,false,null,0,[0.5,0]);
            _DisplayDepth(graph.saved,graph.key[0]);
        }
        map.notify("onDraw");
        chart.notify("onDraw");
    }
    function _Rectangle(graphics,x,y,w,h,color) {
        graphics.newPath();
        graphics.rectPath(x,y,w,h);
        graphics.fillPath(graphics.newBrush(graphics.BrushType.SOLID_COLOR,color));
    }
    map.onDraw=function () {
        if (!graph) return;
        var g=this.graphics,w=this.size.width,h=this.size.height;
        _Rectangle(g,0,0,w,h,[0.08,0.08,0.08,1]);
        var points=_ReferencePoints(graph);
        for (var i=0;i<points.length;i++) {
            var p=points[i], x=(p.leftX+0.5)*w,y=(p.target*graph.w/graph.h+0.5)*h;
            var error=Math.abs(VerticalError(p,graph.key,graph.w));
            var intensity=Clamp(error/3,0,1);
            if (i+1===Number(pointIndex.text)) _Rectangle(g,x-6,y-6,12,12,[1,1,1,1]);
            _Rectangle(g,x-4,y-4,8,8,[intensity,1-intensity,0.1,1]);
        }
    };
    map.addEventListener("mousedown",function(event) {
        if (!graph) return;
        var best=Infinity, index=0;
        for (var i=0;i<graph.q.references.length;i++) {
            var r=graph.q.references[i];
            var dx=(r[0]+0.5)*map.size.width-event.clientX;
            var dy=(r[1]*graph.w/graph.h+0.5)*map.size.height-event.clientY;
            if (dx*dx+dy*dy<best) {best=dx*dx+dy*dy;index=i;}
        }
        pointIndex.text=String(index+1);
        loadPoint.onClick();
    });
    chart.onDraw=function () {
        if (!graph || !graph.q.depth) return;
        var g=this.graphics,w=this.size.width,h=this.size.height,d=graph.q.depth;
        var peak=Math.max.apply(null,d.bins),options=graph.saved.depthOptions;
        _Rectangle(g,0,0,w,h,[0.08,0.08,0.08,1]);
        for (var i=0;i<d.bins.length;i++) {
            var disparity=(i-8)*d.limit/8, height=(h-2)*d.bins[i]/Math.max(1,peak);
            if (!height) continue;
            var critical=disparity < -options.front || disparity > options.back;
            _Rectangle(g,i*w/17,h-height,w/17-1,height,critical?[1,0.3,0.12,1]:[0.2,0.7,0.9,1]);
        }
        _Rectangle(g,w/2,0,1,h,[1,1,1,1]);
    };
    function _ShowPoint() {
        graph=null;
        diagnosticLabel.text="Analysierten Justagepunkt wählen";
        validationLabel.text="";
        var g=_Measurement(), index=Number(pointIndex.text)-1;
        if (!g.q.references[index]) throw new Error("Paar 1 bis "+g.q.references.length+" wählen.");
        graph=g;
        var r=g.q.references[index], values=[r[0]*g.w+g.w/2,r[1]*g.w+g.h/2,r[2]*g.w+g.w/2,r[3]*g.w+g.h/2];
        for (var i=0;i<4;i++) coordinatesFields[i].text=values[i].toFixed(3);
        diagnosticLabel.text=g.q.references.length+" Paare · Höhenfehler grün 0 bis rot ≥ 3 px · Tiefe darunter";
        var v=g.q.validation;
        validationLabel.text=v && v.count ? v.count+" Kontrollpaare bei Analyse: "+v.before.toFixed(2)+" → "+v.after.toFixed(2)+" px" : "Keine separate Kontrollmessung";
        _RefreshGraph();
        return "Koordinaten in Pixeln der Originalaugen.";
    }
    loadPoint.onClick=pointIndex.onChange=_Run(_ShowPoint);
    function _EyePoints(write) {
        var g=_Measurement(), stereo=g.target.layer.containingComp, time=g.target.comp.time;
        var index=Number(pointIndex.text)-1, r=g.q.references[index];
        if (!r) throw new Error("Gültiges Paar wählen.");
        var eyes=[stereo.layer("Left"),g.target.layer];
        var name="ECS3D Pair "+(index+1);
        if (write) app.beginUndoGroup("ECS3D Referenzpaar");
        try {
            for (var i=0;i<2;i++) {
                var effects=eyes[i].property("ADBE Effect Parade"), marker=effects.property(name);
                if (!marker && write) {
                    marker=effects.addProperty("Point Control");
                    marker.name=name;
                }
                if (!marker) throw new Error("Zuerst das Paar im Bild öffnen.");
                var prop=marker.property(1);
                if (write) {
                    if (!prop.numKeys || Math.abs(prop.keyTime(prop.nearestKeyIndex(time))-time)>0.00001)
                        prop.setValueAtTime(time,[r[2*i]*g.w+g.w/2,r[2*i+1]*g.w+g.h/2]);
                } else {
                    var point=prop.valueAtTime(time,true);
                    coordinatesFields[2*i].text=String(point[0]);
                    coordinatesFields[2*i+1].text=String(point[1]);
                }
            }
            if (write) {
                stereo.openInViewer();
                stereo.time=time;
                eyes[0].selected=true;
                eyes[1].selected=true;
                for (var j=0;j<2;j++) eyes[j].effect(name).property(1).selected=true;
            }
        } finally { if (write) app.endUndoGroup(); }
        return write ? name+" auf Left und Right verschieben, dann Bildpunkte übernehmen." :
            "Koordinaten prüfen und Paar übernehmen.";
    }
    overlayPoint.onClick=_Run(function () { return _EyePoints(true); });
    readOverlay.onClick=_Run(function () { return _EyePoints(false); });
    updatePoint.onClick=_Run(function () {
        var g=_Measurement(), index=Number(pointIndex.text)-1;
        if (!graph || g.target.layer.id!==graph.target.layer.id || g.key[0]!==graph.key[0] || !g.q.references[index])
            throw new Error("Paar erneut anzeigen.");
        var r=g.q.references[index];
        for (var i=0;i<4;i++) {
            var limit=i%2 ? g.h : g.w;
            r[i]=(_Bound(coordinatesFields[i],limit)-limit/2)/g.w;
        }
        r[4]=VerticalError({x:r[2],y:r[3],target:r[1]},g.key,g.w);
        g.q.manualReferences=true;
        g.q.depth=DepthAt(_ReferencePoints(g),g.key,g.w,g.saved.depthOptions,false,null,0,[0.5,0]);
        ProjectAnalysis(g.target.layer,g.saved);
        _ShowPoint();
        return "Paar gespeichert. Geometrie bei Bedarf neu optimieren.";
    });
    refit.onClick=_Run(function () {
        var g=_Measurement(),ids=[];
        for (var i=1;i<=5;i++) if (checks[i-1].value) ids.push(i);
        if (!ids.length) throw new Error("Geometrieparameter markieren.");
        var fit=FitStereo(_ReferencePoints(g),g.w,ids.join(","),g.key);
        _WritePoint(ids.join(","),fit.key);
        var update={keys:[fit.key],automaticIds:[ids]};
        RememberAutomaticValues(update,g.saved,false);
        g.saved.automaticCurves=update.automaticCurves;
        for (var j=0;j<ids.length;j++) g.saved.keys[g.index][ids[j]]=fit.key[ids[j]];
        g.q.depth=DepthAt(_ReferencePoints(g),fit.key,g.w,g.saved.depthOptions,false,null,0,[0.5,0]);
        g.q.refit={before:fit.beforePx,after:fit.afterPx};
        for (var n=0;n<g.q.references.length;n++) {
            var ref=g.q.references[n];
            ref[4]=VerticalError({x:ref[2],y:ref[3],target:ref[1]},fit.key,g.w);
        }
        ProjectAnalysis(g.target.layer,g.saved);
        read.onClick();
        return "Neu optimiert: "+fit.beforePx.toFixed(2)+" → "+fit.afterPx.toFixed(2)+" px";
    });
    var raster = analysis.add("group");
    raster.add("statictext", undefined, "Intervall (Sekunden)");
    var interval = raster.add("edittext", undefined, "5");
    interval.characters = 7;
    var wasmAnalysis=analysis.add("checkbox",undefined,"Rust/WASM-Analyse verwenden");
    wasmAnalysis.value=true;
    var fine = analysis.add("checkbox",undefined,"Zweistufige Suche (80 und 160 Pixel breit)");
    fine.value=true;
    var validateGeometry=analysis.add("checkbox",undefined,"Einfachere Geometrie anhand von Kontrollpunkten bevorzugen");
    var adaptive = analysis.add("checkbox",undefined,"Szenenschnitte und starke Bildänderungen prüfen");
    var cacheRow=analysis.add("group"), imageCache={order:[]};
    var reuse=cacheRow.add("checkbox",undefined,"Bildproben puffern");
    reuse.helpTip="Bei Medienwechsel oder Änderungen an der Quelle den Puffer leeren.";
    cacheRow.add("button",undefined,"Puffer leeren").onClick=function () {
        imageCache={order:[]};
        status.text=_Translate("Bildpuffer geleert.");
    };
    var tolerance=_Input(raster,"Fehler (px)",2);
    tolerance.helpTip="Bei adaptiver Analyse Zwischenpunkte behalten, wenn der interpolierte Fehler diesen Wert überschreitet und die Korrektur hilft.";
    var geometrySmooth=_Input(geometry.add("group"),"Geometrie glätten (Sekunden)",0);
    var localMatch = analysis.add("checkbox", undefined, "Lokalen Stereoabgleich anwenden");
    localMatch.value = false;
    localMatch.helpTip = "Ergänzt ECS3D Local Match im Analysebereich. Vorhandene Korrekturen bleiben erhalten.";
    var analyze = analysis.add("button", undefined, "Arbeitsbereich analysieren und Keyframes setzen");
    analyze.helpTip = "Bildpaare suchen, Ausreißer entfernen, Geometrie evolutionär optimieren und Keyframes setzen.";
    var source = analysis.add("statictext", undefined, "Keine Projektanalyse");
    var names = ["Rotation (°)", "Höhe (px)", "Maßstab", "Perspektive X", "Perspektive Y", "Konvergenz (px)",
        "Rot Faktor", "Grün Faktor", "Blau Faktor", "Rot Offset", "Grün Offset", "Blau Offset"];
    var checks = [], fields = [], sliders = [], centers = [];
    var spans = [2, 25, 0.05, 0.05, 0.05, 100, 0.2, 0.2, 0.2, 0.1, 0.1, 0.1];
    var displayedFrame = null, displayedComp = null;
    function _Bind(_index) {
        var slider = sliders[_index], field = fields[_index];
        function _UpdateSlider() {
            var active = app.project.activeItem;
            if (active.id !== displayedComp || Math.round(active.time/active.frameDuration) !== displayedFrame) {
                var offset = slider.value;
                read.onClick();
                slider.value = offset;
            }
            field.text = String(Number((centers[_index] + slider.value * spans[_index] / 1000).toFixed(6)));
            checks[_index].value = true;
            return _ApplyControl();
        }
        function _ApplyControl() {
            if (!direct.value) return "Vorschau aus. Justagepunkt mit der Schaltfläche setzen.";
            return _WritePoint(String(_index + 1));
        }
        slider.onChanging = _Run(_UpdateSlider);
        slider.onChange = _Run(_UpdateSlider);
        field.onChange = _Run(function () {
            var value = _Number(field.text);
            centers[_index] = value;
            slider.value = 0;
            checks[_index].value = true;
            return _ApplyControl();
        });
    }
    for (var i = 0; i < names.length; i++) {
        var row = (i === 5 ? depthTab : i < 5 ? geometry : color).add("group");
        var check = row.add("checkbox", undefined, names[i]);
        check.preferredSize.width = 155;
        check.value = true;
        checks.push(check);
        var slider = row.add("slider", undefined, 0, -1000, 1000, {name:"adjust"+i});
        slider.preferredSize.width = 150;
        slider.enabled = true;
        sliders.push(slider);
        var initial = i === 2 || (i >= 6 && i <= 8) ? 1 : 0;
        centers.push(initial);
        var field = row.add("edittext", undefined, "");
        field.characters = 11;
        field.text = String(initial);
        fields.push(field);
        _Bind(i);
    }
    var restoreGeometry = geometry.add("button", undefined, "Automatische Geometrie wiederherstellen");
    var lensButton=geometry.add("button",undefined,"Objektivkorrektur für beide Augen einrichten");
    lensButton.onClick=_Run(function () {
        var right=AlignmentTarget().layer, stereo=right.containingComp;
        var eyes=[stereo.layer("Left"),right], added=[];
        app.beginUndoGroup("ECS3D Objektivkorrektur");
        try {
            for (var i=0;i<eyes.length;i++) {
                var effects=eyes[i].property("ADBE Effect Parade");
                if (effects.property("ECS3D Lens")) continue;
                var lens=effects.addProperty("Lens Distortion");
                added.push(lens);
                lens.name="ECS3D Lens";
                lens.moveTo(1);
            }
        } catch (error) {
            while (added.length) added.pop().remove();
            throw error;
        } finally { app.endUndoGroup(); }
        return "In "+stereo.name+" unter Left und Right jeweils ECS3D Lens einstellen, dann neu analysieren.";
    });
    var autoCrop = geometry.add("checkbox",undefined,"Bildränder nach Analyse und Wiederherstellung beschneiden");
    autoCrop.value=true;
    var cropButton = geometry.add("button",undefined,"Gemeinsamen Bildbeschnitt berechnen");
    cropButton.onClick=_Run(function () { return _CropSelection(false); });
    function _CropSelection(oneFrame) {
        var target=AlignmentTarget(), comp=target.comp, index=scope.selection.index;
        var start=index===1 ? _Number(from.text) : index===2 ? 0 : comp.workAreaStart;
        var end=index===1 ? _Number(to.text) : index===2 ? comp.duration : start+comp.workAreaDuration;
        if (oneFrame) {
            start=comp.time;
            end=start+comp.frameDuration;
        }
        return "Gemeinsamer Zoom: "+CropStereo(target,start,end).toFixed(2)+" %";
    }
    var restoreColor = color.add("button", undefined, "Automatische Farbe wiederherstellen");
    var editMask=color.add("button",undefined,"Freie Maske für lokalen Abgleich bearbeiten");
    editMask.onClick=_Run(function () {
        var target=AlignmentTarget(), stereo=target.layer.containingComp, time=target.comp.time;
        var layer=null;
        for (var i=1;i<=stereo.numLayers;i++) {
            var candidate=stereo.layer(i);
            if (candidate.adjustmentLayer && candidate.enabled && candidate.inPoint<=time && time<candidate.outPoint &&
                candidate.property("ADBE Effect Parade").property("ECS3D Local Match")) {
                layer=candidate;
                break;
            }
        }
        if (!layer) throw new Error("Zuerst lokalen Stereoabgleich im gewünschten Bereich anwenden.");
        var masks=layer.property("ADBE Mask Parade"), mask=masks.property("ECS3D Region");
        if (!mask) {
            app.beginUndoGroup("ECS3D Korrekturmaske");
            try {
                mask=masks.addProperty("ADBE Mask Atom");
                mask.name="ECS3D Region";
                var w=stereo.width,h=stereo.height,shape=new Shape();
                shape.vertices=[[w/2,0],[w,0],[w,h],[w/2,h]];
                shape.closed=true;
                mask.property("ADBE Mask Shape").setValue(shape);
            } catch (error) {
                if (mask) mask.remove();
                throw error;
            } finally { app.endUndoGroup(); }
        }
        stereo.openInViewer();
        stereo.time=time;
        for (var j=1;j<=stereo.numLayers;j++) stereo.layer(j).selected=stereo.layer(j).id===layer.id;
        mask.property("ADBE Mask Shape").selected=true;
        return "ECS3D Region: Maskenpfad und weiche Kante auf der Einstellungsebene bearbeiten.";
    });
    restoreGeometry.helpTip = restoreColor.helpTip =
        "Markierte Parameter am Abspielkopf aus der gespeicherten Analyse übernehmen. Zwischen Justagepunkten wird interpoliert.";
    restoreGeometry.onClick = _Run(function () { return _RestoreAutomatic(1,5); });
    restoreColor.onClick = _Run(function () { return _RestoreAutomatic(7,12); });
    var direct = panel.add("checkbox", undefined, "Live-Justage (Keyframe beim Ändern setzen)");
    direct.value = true;
    var single = panel.add("checkbox", undefined, "Nur dieses Einzelbild korrigieren");
    var manual = panel.add("button", undefined, "Markierte Werte als Justagepunkt setzen");
    var expandable=[area,setupRow,outputButton,curvesButton,follow];
    var sizes=expandable.map(function(widget){return widget.maximumSize;});
    compact.onClick=function () {
        for (var i=0;i<expandable.length;i++) {
            expandable[i].visible=!compact.value;
            expandable[i].maximumSize=compact.value ? [0,0] : sizes[i];
        }
        panel.layout.layout(true);
    };
    var replace = analysis.add("checkbox", undefined, "Vorhandene Schlüssel im Bereich ersetzen");
    replace.value = false;
    var apply = analysis.add("button", undefined, "Gespeicherte Analyse im Bereich anwenden");
    var load = analysis.add("button", undefined, "Externe Analyse importieren …");
    apply.enabled = false;
    var showKeys = analysis.add("button", undefined, "Keyframes in Vorschau markieren");
    var keyInfo = analysis.add("statictext", undefined, "", {multiline:true});
    keyInfo.preferredSize = [410, 38];
    function _KeyInfo(target) {
        var frames = [], seen = {}, count = 0, step = target.comp.frameDuration;
        for (var i = 1; i <= 12; i++) {
            var prop = target.property(i);
            count += prop.numKeys;
            for (var k = 1; k <= prop.numKeys; k++) {
                var frame = Math.round(prop.keyTime(k) / step);
                if (!seen[frame]) frames.push(frame);
                seen[frame] = true;
            }
        }
        frames.sort(function (a,b) { return a-b; });
        var owner = target.controller || target.layer;
        var label = owner.containingComp.name+" / "+owner.name+" · "+count+" Keyframes";
        keyInfo.text = label + (count ? "\nFrames: "+frames.slice(0,12).join(", ")+(frames.length>12?" …":"") : "");
        var current = Math.round(target.comp.time / step);
        position.text = (seen[current] ? (frames.indexOf(current)+1)+"/"+frames.length+" · " : "") + "Frame " + current;
        if (seen[current]) {
            var curves=AutomaticCurves(ProjectAnalysis(target.layer)), changed=false, known=false;
            var localTime=current*step-target.layer.startTime;
            for (var id=1;id<=12;id++) {
                var curve=curves[id] || [], matched=false;
                var prop=target.property(id);
                if (!prop.numKeys || Math.abs(prop.keyTime(prop.nearestKeyIndex(current*step))-current*step)>step/4) continue;
                for (var n=0;n<curve.length;n++) {
                    if (Math.abs(curve[n][0]-localTime)>step/4) continue;
                    matched=known=true;
                    if (Math.abs(prop.valueAtTime(current*step,true)-curve[n][1])>0.00001) changed=true;
                    break;
                }
                if (!matched) changed=true;
            }
            keyInfo.text+=(known ? changed ? " · geändert" : " · Automatik" : " · zusätzlicher Punkt");
        }
        return frames;
    }
    function _Jump(direction, boundary) {
        var target = AlignmentTarget(), comp = target.comp, frames = _KeyInfo(target);
        var current = Math.round(comp.time / comp.frameDuration);
        for (var i=0; i<frames.length; i++) {
            var frame = frames[direction > 0 ? i : frames.length-1-i];
            if ((!boundary && (frame-current)*direction <= 0) || frame < 0 || frame*comp.frameDuration >= comp.duration) continue;
            comp.time = frame*comp.frameDuration;
            read.onClick();
            return status.text;
        }
        return "Kein weiterer Keyframe in dieser Richtung.";
    }
    previous.onClick = _Run(function () { return _Jump(-1); });
    next.onClick = _Run(function () { return _Jump(1); });
    firstKey.onClick = _Run(function () { return _Jump(1,true); });
    lastKey.onClick = _Run(function () { return _Jump(-1,true); });
    function _RevealKeys() {
        var target = AlignmentTarget(), comp = target.comp, frames = _KeyInfo(target);
        var markers = comp.markerProperty, step = comp.frameDuration, occupied = {};
        var first = Math.round(comp.workAreaStart/step);
        var end = Math.round((comp.workAreaStart+comp.workAreaDuration)/step);
        var wanted = {}, i, frame;
        for (i=0;i<frames.length;i++) wanted[frames[i]]=true;
        app.beginUndoGroup("ECS3D Vorschau-Markierungen");
        try {
            for (i=markers.numKeys;i>=1;i--) {
                frame = Math.round(markers.keyTime(i)/step);
                if (frame<first || frame>=end) continue;
                if (!wanted[frame] && markers.keyValue(i).comment==="ECS3D ◆ "+frame)
                    markers.removeKey(i);
                else occupied[frame]=true;
            }
            for (i=0;i<frames.length;i++) {
                frame = frames[i];
                if (frame>=first && frame<end && !occupied[frame])
                    markers.setValueAtTime(frame*step,new MarkerValue("ECS3D ◆ "+frame));
            }
        } finally { app.endUndoGroup(); }
        return "Keyframe-Positionen im Arbeitsbereich von "+comp.name+" aktualisiert.";
    }
    showKeys.onClick = _Run(_RevealKeys);
    tabs.selection = geometry;
    var status = panel.add("statictext", undefined, "Rechte Ebene mit ECS3D Align auswählen.", {multiline:true});
    status.preferredSize = [420, 36];
    function _Number(_text) {
        var value = Number(_text.replace(",", "."));
        if (!/\S/.test(_text) || !isFinite(value)) throw new Error("Zahl erforderlich.");
        return value;
    }
    function _Selection() {
        var ids = [];
        for (var i = 0; i < checks.length; i++) if (checks[i].value) ids.push(i + 1);
        if (!ids.length) throw new Error("Parameter auswählen.");
        return ids.join(",");
    }
    function _Run(_action) {
        return function () {
            try { status.text = _action(); }
            catch (error) { status.text = _Translate(String(error.message || error)); }
        };
    }
    function _ShowAnalysis(saved) {
        data = saved;
        apply.enabled = !!saved;
        source.text = saved ? _Translate("Justagepunkte im Projekt") + ": " + saved.keys.length : _Translate("Keine Projektanalyse");
    }
    function _AnalysisSelection() {
        var ids = [];
        for (var i = 0; i < checks.length; i++) {
            if (checks[i].value && (i !== 5 || depthMode.selection.index !== 0)) ids.push(i+1);
        }
        if (!ids.length) throw new Error("Parameter für die Analyse auswählen.");
        return ids.join(",");
    }
    var progressRow = panel.add("group");
    var bar = progressRow.add("progressbar", undefined, 0, 100);
    bar.preferredSize = [300, 16];
    var cancel = progressRow.add("button", undefined, "Abbrechen");
    cancel.enabled = false;
    var job = null, timer = null, callback = "";
    function _Busy(active) {
        compare.enabled = outputButton.enabled = curvesButton.enabled = previewRow.enabled = navigation.enabled = area.enabled = tabs.enabled = setupRow.enabled = manual.enabled = !active;
        direct.enabled = single.enabled = !active;
        cancel.enabled = active;
    }
    function _Finish(message, success) {
        if (timer !== null) app.cancelTask(timer);
        timer = null;
        if (callback) delete $.global[callback];
        job = null;
        _Busy(false);
        bar.value = success ? 100 : 0;
        status.text = message;
    }
    function _Summary(result, count) {
        _ShowAnalysis(result);
        read.onClick();
        var before = 0, after = 0, generations = 0;
        for (var i=0;i<result.quality.length;i++) {
            before += result.quality[i].beforePx;
            after += result.quality[i].afterPx;
            generations += result.quality[i].generations;
        }
        var n = result.quality.length;
        try {
            var current=AlignmentTarget();
            if (!current.controller && current.comp.id!==current.layer.containingComp.id) ShowStereoCurves();
            if (autoCrop.value) CropStereo(current,current.layer.startTime+result.region[0],current.layer.startTime+result.region[1]);
            _RevealKeys();
        }
        catch (error) { return count+" Kurven geändert. Anzeige fehlgeschlagen: "+error; }
        if (!count && !replace.value)
            return "Keine Kurve geändert. Vorhandene Keyframes sind geschützt.\nZum Neuberechnen „Vorhandene Schlüssel im Bereich ersetzen“ aktivieren.";
        var engine=result.quality[n-1].engine || "JSX";
        status.helpTip=result.fallback || engine;
        return engine+(result.fallback ? " (Fallback)" : "")+" · "+n+" Messungen, "+count+" Kurven geändert.\nEvolution: "+
            generations+" Generationen, Ø Höhenfehler "+(before/n).toFixed(2)+" → "+(after/n).toFixed(2)+" px";
    }
    function _Schedule() {
        timer = app.scheduleTask("$.global." + callback + "()", 10, false);
    }
    function _Tick() {
        timer = null;
        if (!job) return;
        try {
            var state = job.step();
            if (state.done) {
                _Finish(_Summary(state.result,state.count),true);
                return;
            }
            bar.value = state.percent;
            status.text = state.percent+" % · "+state.label;
            _Schedule();
        } catch (error) { _Finish(String(error),false); }
    }
    cancel.onClick = function () { _Finish("Analyse abgebrochen. Keine Keyframes gesetzt.",false); };
    panel.onClose = function () {
        _StopFollowing();
        if (job) cancel.onClick();
        return true;
    };
    analyze.onClick = function () {
        if (job) return;
        try {
            job = StartStereoAnalysis(_Number(interval.text),_AnalysisSelection(),replace.value,_DepthOptions(),localMatch.value,reuse.value ? imageCache : null);
            callback = "ecs3dAnalysis" + Date.now();
            $.global[callback] = _Tick;
            _Busy(true);
            bar.value = 0;
            status.text = "0 % · Analyse startet …";
            _Schedule();
        } catch (error) { _Finish(String(error),false); }
    };
    load.onClick = _Run(function () {
        var file = File.openDialog("ECS3D-Analyse auswählen", "*.json");
        if (!file) return "Abgebrochen.";
        if (!file.open("r")) throw new Error("Datei nicht lesbar.");
        var imported;
        try { imported = JSON.parse(file.read()); } finally { file.close(); }
        if (!imported.keys || !imported.keys.length || !(imported.fps>0)) throw new Error("Ungültige Analyse.");
        ProjectAnalysis(AlignmentTarget().layer, imported);
        _ShowAnalysis(imported);
        for (var i = 6; i < 12; i++) checks[i].value = !!imported.color;
        return "Bereich und Parameter auswählen.";
    });
    setup.onClick = function () {
        try {
            AlignmentTarget(true);
            read.onClick();
        } catch (error) { status.text = _Translate(String(error.message || error)); }
    };
    read.onClick = _Run(function () {
        var effect = AlignmentTarget();
        var pairComp=effect.layer.containingComp;
        if (syncOwner!==pairComp.id && effect.layer.name==="Right") {
            var leftEye=pairComp.layer("Left");
            if (leftEye) {
                var offset=Math.round((leftEye.startTime-effect.layer.startTime)/pairComp.frameDuration);
                leftFrame.text=String(Math.max(0,-offset));
                rightFrame.text=String(Math.max(0,offset));
                syncInfo.text="R − L = "+offset+" fr";
                syncOwner=pairComp.id;
            }
        }
        var comp = effect.comp;
        compareOriginal=(effect.layer.containingComp.comment || "").indexOf("ECS3D.bypass=")>=0;
        compare.text=_Translate(compareOriginal ? "Original aktiv · Korrektur einschalten" : "Original / Korrektur umschalten");
        var original = _OriginalView(comp);
        if (comp.comment === "ECS3D.preview.v1" || original >= 0) {
            var layer = original >= 0 ? _ViewLayer(comp) : comp.layer(1);
            var display = layer && layer.enabled ? layer.property("ADBE Effect Parade").property("ECS3D Preview") : null;
            updatingView = true;
            try {
                view.selection = display ? Math.round(display.property(1).value)-1 : original;
                swap.value = display ? display.property(2).value > 0.5 : false;
            } finally { updatingView = false; }
        }
        _ShowAnalysis(ProjectAnalysis(effect.layer));
        if (settingsLayer !== effect.layer.id && data && data.depthOptions) {
            var options=data.depthOptions;
            wasmAnalysis.value=options.wasm!==false;
            fine.value=!!options.fine;
            validateGeometry.value=!!options.validateGeometry;
            adaptive.value=!!options.adaptive;
            geometrySmooth.text=String(options.geometrySmooth || 0);
            tolerance.text=String(options.tolerance===undefined ? 2 : options.tolerance);
            depthMode.selection=options.mode;
            front.text=String(options.front);
            back.text=String(options.back);
            weight.text=String(options.weight);
            smooth.text=String(options.smooth);
            colorSmooth.text=String(options.colorSmooth || 0);
            focusX.text=String(options.x);
            focusY.text=String(options.y);
            floating.value=!!options.window;
            interval.text=String(data.interval);
            for (var j=0;j<checks.length;j++)
                checks[j].value=(","+data.selection+",").indexOf(","+(j+1)+",")>=0;
        }
        settingsLayer=effect.layer.id;
        _DisplayDepth(data,comp.time-effect.layer.startTime);
        if (effect.needsSetup) return "Die Regler werden bei der ersten Justage automatisch eingerichtet.";
        try { _ShowPoint(); } catch (error) { graph=null; _RefreshGraph(); }
        _KeyInfo(effect);
        displayedComp = comp.id;
        displayedFrame = Math.round(comp.time/comp.frameDuration);
        for (var i = 0; i < fields.length; i++) {
            centers[i] = effect.property(i+1).valueAtTime(comp.time, true);
            fields[i].text = String(centers[i]);
            sliders[i].value = 0;
            sliders[i].enabled = true;
        }
        return effect.layer.name + " · 12 Regler bereit · " + comp.time + " s";
    });
    function _RestoreAutomatic(first,last) {
        var target=AlignmentTarget(), comp=target.comp;
        var time=Math.round(comp.time/comp.frameDuration)*comp.frameDuration-target.layer.startTime;
        var curves=AutomaticCurves(ProjectAnalysis(target.layer));
        var ids=[], values=[], epsilon=comp.frameDuration/10000;
        for (var id=1;id<=12;id++) {
            values[id]=0;
            if (id<first || id>last || !checks[id-1].value) continue;
            var curve=curves[id];
            if (!curve || !curve.length || time<curve[0][0]-epsilon || time>curve[curve.length-1][0]+epsilon) continue;
            var i=0;
            while (i+1<curve.length && curve[i+1][0]<=time+epsilon) i++;
            var a=curve[i], b=curve[i+1];
            values[id]=a[1];
            if (b && time>a[0]+epsilon)
                values[id]+=(b[1]-a[1])*(time-a[0])/(b[0]-a[0]);
            ids.push(id);
        }
        if (!ids.length) throw new Error("Für die markierten Parameter ist hier kein Automatikwert gespeichert.");
        _WritePoint(ids.join(","),values);
        read.onClick();
        return ids.length+" Automatikwerte am Abspielkopf wiederhergestellt."+
            (first===1 && autoCrop.value ? "\n"+_CropSelection(single.value) : "");
    }
    function _WritePoint(selection, automatic) {
        var target = AlignmentTarget();
        var comp = target.comp;
        var layer = target.layer;
        var t = Math.round(comp.time / comp.frameDuration) * comp.frameDuration;
        var key = automatic || [];
        key[0] = t-layer.startTime;
        if (!automatic) {
            for (var i = 0; i < fields.length; i++) key.push(checks[i].value ? _Number(fields[i].text) : 0);
        }
        var index = scope.selection.index;
        var selectedScope = ["work","custom","source"][index];
        var first = index === 1 ? _Number(from.text) : comp.workAreaStart;
        var end = index === 1 ? _Number(to.text) : comp.workAreaStart + comp.workAreaDuration;
        if (index !== 2 && !(t >= first - 0.000001 && t < end - 0.000001)) {
            throw new Error("Abspielkopf außerhalb der Auswahl.");
        }
        AlignmentTarget(true);
        var count = ApplyAlignment({keys:[key], region:null, fps:1/comp.frameDuration, color:true},
            single.value ? "custom" : selectedScope, single.value ? t : first,
            single.value ? t+comp.frameDuration : end, selection, "point");
        if (graph && graph.target.layer.id===layer.id && Math.abs(graph.key[0]-key[0])<0.00001) {
            var changedIds=selection.split(",");
            for (var n=0;n<changedIds.length;n++) graph.key[changedIds[n]]=key[changedIds[n]];
            _RefreshGraph();
        }
        _RevealKeys();
        if (selection.indexOf(",") < 0) {
            return names[Number(selection)-1] + " = " + key[Number(selection)] + " bei " + t.toFixed(3) + " s";
        }
        return count + " Parameter am aktuellen Bild gesetzt.";
    }
    manual.onClick = _Run(function () { return _WritePoint(_Selection()); });
    apply.onClick = _Run(function () {
        _ShowAnalysis(ProjectAnalysis(AlignmentTarget().layer));
        if (!data) throw new Error("Keine Analyse auf dieser Ebene.");
        var selection = _Selection();
        if (data.selection) {
            var available = [];
            for (var i=0;i<checks.length;i++) {
                if (checks[i].value && (","+data.selection+",").indexOf(","+(i+1)+",")>=0) available.push(i+1);
            }
            if (!available.length) throw new Error("Analysierte Parameter auswählen.");
            selection = available.join(",");
        }
        var index = scope.selection.index;
        AlignmentTarget(true);
        var count = ApplyAlignment(data, ["work","custom","source"][index],
            index === 1 ? _Number(from.text) : 0, index === 1 ? _Number(to.text) : 0,
            selection, replace.value ? "replace" : "keep",false,localMatch.value);
        _RevealKeys();
        return count + " Parameter aktualisiert.";
    });
    read.onClick();
    panel.onResizing = panel.onResize = function () { this.layout.resize(); };
    _BindLabels(panel);
    _Language();
    if (panel instanceof Window) panel.show();
}(this));
