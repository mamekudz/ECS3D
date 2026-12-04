var ECS3DControls = ["Rotation", "Height", "Scale", "Perspective X", "Perspective Y", "Convergence",
    "Red gain", "Green gain", "Blue gain", "Red offset", "Green offset", "Blue offset"];

function AlignmentTarget(prepare) {
    var comp = app.project.activeItem;
    if (!comp || !comp.layers) throw new Error("Komposition öffnen.");
    var stereo = comp;
    if (comp.name === "CHD Anaglyph" || comp.name === "CHD Overlay 50%") {
        stereo = comp.layer(1).source;
        if (!stereo || stereo.name !== "CHD Stereo") throw new Error("CHD Stereo öffnen.");
    }
    if (comp.comment === "ECS3D.preview.v1") stereo = comp.layer(1).source;
    var layer = stereo.name === "CHD Stereo" || stereo !== comp ? stereo.layer("Right") :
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
    return {comp:comp, layer:layer, property:property, needsSetup:!align && !found};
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
function SampleEye(text, layer, time, width, height, pixels, batch) {
    var dx = layer.width / width, dy = layer.height / height;
    var start = pixels.length;
    var end = Math.min(start + batch, width * height);
    text.expression = 'var l=thisComp.layer(' + layer.index + '),a=[];' +
        'for(var i=' + start + ';i<' + end + ';i++){' +
        'var v=l.sampleImage([(i%' + width + '+0.5)*' + dx +
        ',(Math.floor(i/' + width + ')+0.5)*' + dy + '],[' +
        dx/2 + ',' + dy/2 + '],false,time);' +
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
        for (var v=Math.max(3,y-4);v<=Math.min(h-4,y+4);v++) {
            for (var u=Math.max(2,x-12);u<=Math.min(w-3,x+12);u++) {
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

function FitStereo(pairs, width, selected, initial) {
    if (pairs.length<10) throw new Error("Zu wenige eindeutige Bildpaare: "+pairs.length);
    function median(values) {
        values.sort(function(a,b){return a-b;});
        var i=Math.floor(values.length/2);
        return (values[i]+values[values.length-1-i])/2;
    }
    function enabled(id) { return (","+selected+",").indexOf(","+id+",")>=0; }
    // Fit only vertical residuals. Horizontal disparity carries stereo depth.
    function error(p,k) {
        var angle=k[1]*Math.PI/180;
        return width*((k[3]*(Math.sin(angle)*p.x+Math.cos(angle)*p.y)+k[2]/width)/
            (1+k[4]*p.x+k[5]*p.y)-p.target);
    }
    function loss(k) {
        var sum=0;
        for (var i=0;i<pairs.length;i++) {
            var e=error(pairs[i],k);
            sum+=Math.log(1+e*e/9);
        }
        return sum/pairs.length;
    }
    var key=initial.slice();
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
    for (var i=0;i<good.length;i++) errors.push(Math.abs(error(good[i],key)));
    residual=median(errors);
    MatchColor(good,key,enabled);
    return {key:key,good:good,pairs:good.length,medianPx:residual,generations:evolution.generations,
        beforePx:evolution.beforePx,afterPx:evolution.afterPx};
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

function StartStereoAnalysis(interval, selection, replaceExisting, options, localMatch) {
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
    var width = 80, height = Math.max(16, Math.round(right.height * width / right.width));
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

    function measure(current, time) {
        var initial = [0], editable = [];
        for (var id = 1; id <= 12; id++) {
            var prop = current.property(id);
            initial.push(prop.valueAtTime(time, true));
            var locked = !replaceExisting && prop.numKeys &&
                Math.abs(prop.keyTime(prop.nearestKeyIndex(time))-time) < 0.0001/fps;
            if (!locked && (","+selection+",").indexOf(","+id+",") >= 0) editable.push(id);
        }
        var fit = FitStereo(StereoMatches(a,b,width,height),right.width,editable.join(","),initial);
        var focus = [options.x/100, (options.y/100-0.5)*right.height/right.width];
        if (options.mode===3) {
            var marker=left.property("ADBE Effect Parade").property("ECS3D Focus");
            if (marker) {
                var point=marker.property(1).valueAtTime(time,false);
                focus=[point[0]/right.width,(point[1]-right.height/2)/right.width];
            }
        }
        var last=result.keys.length-1;
        var elapsed=last<0 ? 0 : time-right.startTime-result.keys[last][0];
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
        result.quality.push({depth:depth,pairs:fit.pairs, medianPx:fit.medianPx, generations:fit.generations,
            beforePx:fit.beforePx, afterPx:fit.afterPx});
        a = [];
        b = [];
    }

    // Never leave a temporary text layer in the project between UI callbacks.
    function sample(layer, time, pixels) {
        var previous = stereo.selectedLayers, probe = null;
        try {
            probe = stereo.layers.addText("ECS3D");
            probe.enabled = false;
            var text = probe.property("ADBE Text Properties").property("ADBE Text Document");
            if (!SampleEye(text,layer,time,width,height,pixels,batch)) batch = Math.max(10,Math.floor(batch/2));
        } finally {
            if (probe) probe.remove();
            for (var i=0;i<previous.length;i++) previous[i].selected = true;
        }
    }

    function step() {
        var current = validate();
        if (result.keys.length === frames.length) {
            RememberAutomaticValues(result,ProjectAnalysis(right));
            return {done:true, result:result, count:ApplyAlignment(result,"work",0,0,selection,
                replaceExisting ? "replace" : "keep",true,localMatch)};
        }
        var time = frames[result.keys.length]/fps;
        if (a.length < size) sample(left,time,a);
        else if (b.length < size) sample(right,time,b);
        else measure(current,time);
        var index = result.keys.length;
        var fraction = (index + (a.length+b.length)/(2*size+batch)) / frames.length;
        var elapsed = (Date.now()-started)/1000;
        var remaining = fraction > 0 ? Math.ceil(elapsed*(1-fraction)/fraction) : 0;
        var phase = a.length < size ? "Links" : b.length < size ? "Rechts" : "Evolution";
        var label = index === frames.length ? "Keyframes setzen" :
            (index+1)+" / "+frames.length+" · "+(frames[index]/fps).toFixed(2)+" s · "+phase;
        if (remaining > 0 && index < frames.length)
            label += " · noch ca. "+Math.floor(remaining/60)+" min "+remaining%60+" s";
        return {done:false, percent:Math.min(99,Math.floor(100*fraction)), label:label};
    }
    return {step:step};
}

// Keep the last computed value for protected keys, independently of manual edits.
function AutomaticCurves(saved) {
    if (saved && saved.automaticCurves) return saved.automaticCurves;
    var curves = {};
    if (!saved) return curves;
    for (var id=1;id<=12;id++) {
        if (id===6 || (id>6 && !saved.color)) continue;
        if (saved.selection && (","+saved.selection+",").indexOf(","+id+",")<0) continue;
        curves[id]=[];
        for (var i=0;i<saved.keys.length;i++)
            curves[id].push([saved.keys[i][0],saved.keys[i][id]]);
    }
    return curves;
}

function RememberAutomaticValues(result,previous) {
    var curves=AutomaticCurves(previous), epsilon=0.0001/result.fps;
    for (var id=1;id<=12;id++) {
        if (id===6) continue;
        var old=curves[id] || [], merged=[], index=0;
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
    var area = panel.add("panel", undefined, "ECS3D · Panel 4 · Zeitbereich der Komposition");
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
    var navigation = panel.add("group");
    var previous = navigation.add("button", undefined, "Voriger Keyframe");
    var next = navigation.add("button", undefined, "Nächster Keyframe");
    var position = navigation.add("statictext", undefined, "");
    position.preferredSize.width = 130;
    var tabs = panel.add("tabbedpanel");
    tabs.alignChildren = ["fill", "top"];
    var geometry = tabs.add("tab", undefined, "Geometrie");
    var depthTab = tabs.add("tab", undefined, "Konvergenz");
    var color = tabs.add("tab", undefined, "Farbe");
    var analysis = tabs.add("tab", undefined, "Analyse");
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
            window:floating.value,colorSmooth:_Bound(colorSmooth,3600)};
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
    var raster = analysis.add("group");
    raster.add("statictext", undefined, "Intervall (Sekunden)");
    var interval = raster.add("edittext", undefined, "5");
    interval.characters = 7;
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
    var restoreColor = color.add("button", undefined, "Automatische Farbe wiederherstellen");
    restoreGeometry.helpTip = restoreColor.helpTip =
        "Markierte Parameter am Abspielkopf aus der gespeicherten Analyse übernehmen. Zwischen Justagepunkten wird interpoliert.";
    restoreGeometry.onClick = _Run(function () { return _RestoreAutomatic(1,5); });
    restoreColor.onClick = _Run(function () { return _RestoreAutomatic(7,12); });
    var direct = panel.add("checkbox", undefined, "Live-Justage (Keyframe beim Ändern setzen)");
    direct.value = true;
    var single = panel.add("checkbox", undefined, "Nur dieses Einzelbild korrigieren");
    var manual = panel.add("button", undefined, "Markierte Werte als Justagepunkt setzen");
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
        var label = target.layer.containingComp.name+" / "+target.layer.name+" · "+count+" Keyframes";
        keyInfo.text = label + (count ? "\nFrames: "+frames.slice(0,12).join(", ")+(frames.length>12?" …":"") : "");
        var current = Math.round(target.comp.time / step);
        position.text = (seen[current] ? "◆ " : "") + "Frame " + current;
        return frames;
    }
    function _Jump(direction) {
        var target = AlignmentTarget(), comp = target.comp, frames = _KeyInfo(target);
        var current = Math.round(comp.time / comp.frameDuration);
        for (var i=0; i<frames.length; i++) {
            var frame = frames[direction > 0 ? i : frames.length-1-i];
            if ((frame-current)*direction <= 0 || frame < 0 || frame*comp.frameDuration >= comp.duration) continue;
            comp.time = frame*comp.frameDuration;
            read.onClick();
            return status.text;
        }
        return "Kein weiterer Keyframe in dieser Richtung.";
    }
    previous.onClick = _Run(function () { return _Jump(-1); });
    next.onClick = _Run(function () { return _Jump(1); });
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
            catch (error) { status.text = String(error); }
        };
    }
    function _ShowAnalysis(saved) {
        data = saved;
        apply.enabled = !!saved;
        source.text = saved ? "Im Projekt: " + saved.keys.length + " Justagepunkte" : "Keine Projektanalyse";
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
        previewRow.enabled = navigation.enabled = area.enabled = tabs.enabled = setupRow.enabled = manual.enabled = !active;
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
        try { _RevealKeys(); }
        catch (error) { return count+" Kurven geändert. Anzeige fehlgeschlagen: "+error; }
        if (!count && !replace.value)
            return "Keine Kurve geändert. Vorhandene Keyframes sind geschützt.\nZum Neuberechnen „Vorhandene Schlüssel im Bereich ersetzen“ aktivieren.";
        return n+" Messungen, "+count+" Kurven geändert.\nEvolution: "+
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
        if (job) cancel.onClick();
        return true;
    };
    analyze.onClick = function () {
        if (job) return;
        try {
            job = StartStereoAnalysis(_Number(interval.text),_AnalysisSelection(),replace.value,_DepthOptions(),localMatch.value);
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
        } catch (error) { status.text = String(error); }
    };
    read.onClick = _Run(function () {
        var effect = AlignmentTarget();
        var comp = effect.comp;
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
        return ids.length+" Automatikwerte am Abspielkopf wiederhergestellt.";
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
    panel.layout.layout(true);
    if (panel instanceof Window) panel.show();
}(this));
