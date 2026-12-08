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
    frames=Math.floor(frames+0.000001);
    if (!(frames>0) || !isFinite(offset)) throw Error("Framebereich prüfen");
    return {fps:fps, left:firstLeft, right:firstRight, frames:frames};
}

// EffectCraft snaps layer starts to frames. Blend consecutive source frames in a precomp.
function FractionalEye(layer) {
    var source=layer.source, prefix="ECS3D.subframe.v1 ";
    if (source && source.layers && String(source.comment).indexOf(prefix)===0) {
        return {source:source.layer(source.numLayers).source, fraction:Number(source.comment.slice(prefix.length))};
    }
    return {source:source,fraction:0};
}

function PairOffset(left,right,fps) {
    return Math.round(((left.startTime-right.startTime)*fps+
        FractionalEye(right).fraction-FractionalEye(left).fraction)*10000)/10000;
}

function remapMotion(comp,layer,start,rate) {
    layer.timeRemapEnabled=true;
    var time=layer.property("ADBE Time Remapping");
    time.setValueAtTime(0,start);
    time.setValueAtTime(comp.duration,start+rate*comp.duration);
    for (var k=time.numKeys;k>1;k--) {
        if (Math.abs(time.keyTime(k)-comp.duration)>0.000001) time.removeKey(k);
    }
    layer.outPoint=comp.duration;
    layer.frameBlendingType=FrameBlendingType.PIXEL_MOTION;
    comp.frameBlending=true;
}

// Estimate local clock offsets in independent windows. Reject isolated peaks
// and keep the fixed offset when the observations cannot establish drift.
function ClockCurve(left,right,offset,events) {
    var guess=Math.round(offset), timing=StereoTiming(left,right,guess), fps=timing.fps;
    var count=Math.min(9,Math.floor(timing.frames/Math.max(60,2*fps)));
    if (count<3) return [];
    var length=Math.min(Math.floor(timing.frames/count),Math.round(6*fps));
    var radius=Math.min(12,Math.floor(length/6)), observations=[];
    var active=app.project.activeItem;
    try {
        for (var i=0;i<count;i++) {
            var first=Math.round((timing.frames-length)*i/(count-1));
            var center=timing.left+first+Math.floor(length/2);
            var audio=null, video=null;
            if (left.hasAudio && right.hasAudio) {
                try {
                    var a=AudioEnvelope(left,timing.left+first,length,fps);
                    var b=AudioEnvelope(right,timing.right+first,length,fps);
                    audio=guess+EnvelopeOffset(a,b,-radius,radius,true);
                } catch (ignored) {}
            }
            try {video=FindStereoOffset(left,right,center,guess,radius,true,events);} catch (ignored) {}
            if (audio!==null && video!==null && Math.abs(audio-video)>1) continue;
            var value=audio===null?video:audio;
            if (value!==null && Math.abs(value-guess)<radius-0.5)
                observations.push({frame:center,offset:value,audio:audio,video:video});
        }
    } finally {if (active && active.layers) active.openInViewer();}
    if (observations.length<3) return [];
    var slopes=[];
    for (var i=0;i<observations.length;i++) {
        for (var j=0;j<i;j++) {
            var a=observations[j], b=observations[i];
            slopes.push((b.offset-a.offset)/(b.frame-a.frame));
        }
    }
    var slope=Quantile(slopes,0.5);
    var intercept=Quantile(observations.map(function(p){return p.offset-slope*p.frame;}),0.5);
    var good=observations.filter(function(p){return Math.abs(p.offset-intercept-slope*p.frame)<=0.45;});
    if (good.length<3 || good[good.length-1].frame-good[0].frame<timing.frames*0.45 ||
        Math.abs(slope)*timing.frames<0.2 || Math.abs(slope)>0.01) return [];
    return good;
}

function ClockOffset(curve,frame) {
    var i=1;
    while (i<curve.length-1 && frame>curve[i].frame) i++;
    var a=curve[i-1], b=curve[i];
    return a.offset+(b.offset-a.offset)*(frame-a.frame)/(b.frame-a.frame);
}

function SeparateFields(source,order) {
    var fps=source.frameRate*2;
    var comp=app.project.items.addComp(source.name+" · "+order,source.width,source.height,
        source.pixelAspect,source.duration,fps);
    try {
        var layer=comp.layers.add(source);
        var effect=layer.property("ADBE Effect Parade").addProperty("ECS3D Preview");
        effect.property(1).setValue(16);
        var parity=effect.property(22);
        parity.expression="(Math.floor(time*"+fps+"+0.001)+"+(order==="BFF"?1:0)+")%2";
        var first=parity.valueAtTime(0,false), second=parity.valueAtTime(1/fps,false);
        if (first===second || first!==(order==="BFF"?1:0)) throw Error("Field timing unavailable");
        return comp;
    } catch(error) {comp.remove();throw error;}
}

function CreateStereoPair(left, right, offset, motion, curve) {
    var timing = StereoTiming(left,right,offset);
    var variable=curve && curve.length>=2;
    if (variable) {
        timing.left=Math.max(0,Math.ceil(-ClockOffset(curve,0)));
        while (timing.left+ClockOffset(curve,timing.left)<0) timing.left++;
        timing.right=timing.left+ClockOffset(curve,timing.left);
        timing.frames=Math.floor(left.duration*timing.fps+0.0001)-timing.left;
        var lastRight=right.duration*timing.fps-1;
        while (timing.frames>0) {
            var last=timing.left+timing.frames-1;
            if (last+ClockOffset(curve,last)<=lastRight+0.00001) break;
            timing.frames--;
        }
        if (timing.frames<1) throw Error("No overlapping frames");
    }
    var duration = timing.frames/timing.fps, width = left.width;
    var names = {}, name = "ECS3D Stereo", number = 1;
    for (var i=1;i<=app.project.numItems;i++) names[app.project.item(i).name]=true;
    while (names[name]) name="ECS3D Stereo "+(++number);
    var comp = app.project.items.addComp(name,2*width,left.height,left.pixelAspect,duration,timing.fps);
    var blends=[];
    function eye(source,label,first,x) {
        var fraction=first-Math.floor(first);
        var clock=variable && label==="Right";
        if (fraction>0 || clock) {
            var mix=app.project.items.addComp(name+" "+label+" · subframe",width,left.height,
                left.pixelAspect,source.duration,timing.fps);
            blends.push(mix);
            mix.comment="ECS3D.subframe.v1 "+fraction;
            if (clock) {
                var raw=mix.layers.add(source);
                remapMotion(mix,raw,fraction/timing.fps,1);
                if (!motion) raw.frameBlendingType=4013;
                var map=raw.property("ADBE Time Remapping");
                var samples=[timing.left];
                for (var n=0;n<curve.length;n++)
                    if (curve[n].frame>timing.left && curve[n].frame<timing.left+timing.frames)
                        samples.push(curve[n].frame);
                samples.push(timing.left+timing.frames-1);
                for (var n=0;n<samples.length;n++) {
                    var frame=samples[n];
                    map.setValueAtTime((Math.floor(first)+frame-timing.left)/timing.fps,
                        (frame+ClockOffset(curve,frame))/timing.fps);
                }
            } else if (motion) {
                remapMotion(mix,mix.layers.add(source),fraction/timing.fps,1);
            } else {
                mix.layers.add(source);
                var next=mix.layers.add(source);
                next.startTime=-1/timing.fps;
                next.inPoint=0;
                if (next.hasAudio) next.audioEnabled=false;
                next.property("ADBE Transform Group").property("ADBE Opacity").setValue(100*fraction);
            }
            source=mix;
            first=Math.floor(first);
        }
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
        for (var i=0;i<blends.length;i++) blends[i].remove();
        throw error;
    }
}

// Compare changes between frames. Static backgrounds and constant exposure
// differences contribute nothing. Each candidate uses the same left frames.
function MotionTrace(text,layer,first,last,fps,events,eye) {
    var trace=[], previous=null;
    for (var frame=first;frame<=last;frame++) {
        var pixels=[], delta=[];
        if (!SampleEye(text,layer,(frame+0.25)/fps,8,5,pixels,40,false))
            throw Error("Bilddaten fehlen.");
        if (previous) {
            for (var i=0;i<pixels.length;i++)
                delta.push(pixels[i][3]-previous[i][3]);
            if (events) {
                // Normal optical flow from the brightness constraint on the
                // same 8 × 5 cells. Suppress flat regions and extreme velocities.
                var horizontal=[], vertical=[];
                for (var j=0;j<40;j++) {
                    var gx=(previous[j%8===7?j:j+1][3]-previous[j%8===0?j:j-1][3])/2;
                    var gy=(previous[j>=32?j:j+8][3]-previous[j<8?j:j-8][3])/2;
                    var factor=-delta[j]/(gx*gx+gy*gy+0.0004);
                    horizontal.push(0.04*Clamp(factor*gx,-1,1));
                    vertical.push(0.04*Clamp(factor*gy,-1,1));
                }
                delta=delta.concat(horizontal,vertical);
            }
            trace.push(delta);
        }
        previous=pixels;
    }
    if (events) {
        var energy=trace.map(function(row){
            var sum=0;
            for (var j=0;j<40;j++) sum+=Math.abs(row[j]);
            return sum/40;
        });
        for (var i=1;i+1<energy.length;i++) {
            var surrounding=Math.min(energy[i-1],energy[i+1]);
            var repeated=surrounding>0.002 && energy[i]<0.05*surrounding;
            var jump=energy[i]>0.015 && energy[i]>4*Math.max(energy[i-1],energy[i+1]);
            if (repeated || jump) events.push({eye:eye,frame:first+i+1,kind:repeated?"repeat?":"jump?"});
        }
    }
    return trace;
}

function RefinedPeak(scores,offset) {
    var a=scores[offset-1], b=scores[offset], c=scores[offset+1];
    if (!(b>a && b>c && a>=0 && c>=0)) return offset;
    return Math.round(10000*(offset+0.5*(a-c)/(a-2*b+c)))/10000;
}

function MotionOffset(a,b,minimum,subframe) {
    var scores={};
    var best=-2, second=-2, offset=0;
    for (var shift=0;shift<=b.length-a.length;shift++) {
        // Similar motion may lie in different columns in the two views.
        // Keep one score per time offset so spatial alternatives do not
        // compete with the same frame in the ambiguity check.
        var score=-2;
        for (var dx=-2;dx<=2;dx++) {
            var aa=0,bb=0,ab=0;
            for (var i=0;i<a.length;i++) {
                for (var j=0;j<a[i].length;j++) {
                    var col=j%8+dx;
                    if (col<0 || col>=8 || j+dx>=a[i].length) continue;
                    var x=a[i][j], y=b[i+shift][j+dx];
                    aa+=x*x;
                    bb+=y*y;
                    ab+=x*y;
                }
            }
            if (aa>0 && bb>0) score=Math.max(score,ab/Math.sqrt(aa*bb));
        }
        scores[minimum+shift]=score;
        if (score>best) {
            second=best;
            best=score;
            offset=minimum+shift;
        } else if (score>second) second=score;
    }
    if (best<0.35 || best-second<0.025) throw Error("Keine eindeutige Bewegung");
    return subframe ? RefinedPeak(scores,offset) : offset;
}

// Use separate temporary compositions so muted tracks in the working pair
// and any other audio layers cannot affect the comparison.
function AudioEnvelope(source,first,count,fps) {
    var comp=app.project.items.addComp("ECS3D Audio",128,72,1,count/fps,fps);
    try {
        var layer=comp.layers.add(source);
        layer.startTime=-first/fps;
        layer.audioEnabled=true;
        comp.openInViewer();
        layer.selected=true;
        var result=app.run("keys.audioToKeyframes",{});
        var amplitude=comp.layer(1);
        if (!result || !amplitude || amplitude.id!==result.layer) throw Error("Keine eindeutige Tonspur");
        var both=amplitude.property("ADBE Effect Parade").property(3).property(1);
        var values=[];
        for (var i=1;i<=Math.min(count,both.numKeys);i++)
            values.push(Math.log(1+both.keyValue(i)));
        return values;
    } finally { comp.remove(); }
}

function EnvelopeOffset(a,b,minimum,maximum,subframe) {
    var scores={};
    var start=Math.max(1,1-minimum),end=Math.min(a.length,b.length-maximum);
    if (end-start<30) throw Error("Keine eindeutige Tonspur");
    var best=-2,second=-2,offset=0;
    for (var shift=minimum;shift<=maximum;shift++) {
        var aa=0,bb=0,ab=0;
        for (var i=start;i<end;i++) {
            var x=a[i]-a[i-1],y=b[i+shift]-b[i+shift-1];
            aa+=x*x; bb+=y*y; ab+=x*y;
        }
        if (aa<0.001 || bb<0.001) continue;
        var score=ab/Math.sqrt(aa*bb);
        scores[shift]=score;
        if (score>best) { second=best; best=score; offset=shift; }
        else if (score>second) second=score;
    }
    if (best<0.25 || best-second<0.04) throw Error("Keine eindeutige Tonspur");
    return subframe ? RefinedPeak(scores,offset) : offset;
}

function FindAudioOffset(pair,radius,subframe) {
    if (!pair.left.hasAudio || !pair.right.hasAudio) throw Error("Keine eindeutige Tonspur");
    var timing=StereoTiming(pair.left,pair.right,pair.offset),fps=timing.fps;
    var count=Math.min(timing.frames,Math.round(12*fps)+2*radius);
    var first=Clamp(pair.center-timing.left-Math.floor(count/2),0,timing.frames-count);
    var active=app.project.activeItem;
    try {
        var a=AudioEnvelope(pair.left,timing.left+first,count,fps);
        var b=AudioEnvelope(pair.right,timing.right+first,count,fps);
        return pair.offset+EnvelopeOffset(a,b,-radius,radius,subframe);
    } finally { if (active && active.layers) active.openInViewer(); }
}

// In upright outdoor footage the lower part often contains nearer objects.
// Compare disparities within columns to cancel a constant convergence shift.
// This is a suggestion only: overhead shots can reverse the depth gradient.
function EyeOrderVote(points,aspect) {
    var votes=[];
    for (var column=0;column<4;column++) {
        var upper=[],lower=[];
        for (var i=0;i<points.length;i++) {
            var p=points[i],x=(p.leftX+p.x)/2,y=(p.target+p.y)*aspect/2;
            if (Math.floor((x+0.5)*4)!==column) continue;
            if (y< -0.06) upper.push(p.leftX-p.x);
            if (y>0.06) lower.push(p.leftX-p.x);
        }
        if (upper.length<3 || lower.length<3) continue;
        var delta=Quantile(lower,0.5)-Quantile(upper,0.5);
        if (Math.abs(delta)>=0.004) votes.push(delta>0 ? 1 : -1);
    }
    if (votes.length<2) return 0;
    var sum=0;
    for (var j=0;j<votes.length;j++) sum+=votes[j];
    return Math.abs(sum)>=0.6*votes.length ? (sum>0 ? 1 : -1) : 0;
}

function StartEyeOrder(pair) {
    var timing=StereoTiming(pair.left,pair.right,pair.offset);
    var w=64,h=Math.max(16,Math.round(w*pair.left.height/pair.left.width));
    var active=app.project.activeItem,frame=0,votes=0,agree=0;
    var samples=Math.min(5,timing.frames);
    function step() {
        if (!app.project.activeItem || app.project.activeItem.id!==active.id) throw Error("Framebereich prüfen");
        var index=Math.floor((frame+0.5)*timing.frames/samples);
        var temp=app.project.items.addComp("ECS3D L/R",pair.left.width,pair.left.height,
            pair.left.pixelAspect,Math.max(pair.left.duration,pair.right.duration),timing.fps);
        var pixels=[[],[]];
        try {
            var layers=[temp.layers.add(pair.left),temp.layers.add(pair.right)];
            var probe=temp.layers.addText("ECS3D");
            var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
            for (var i=0;i<2;i++) {
                var time=(index+(i ? timing.right : timing.left)+0.25)/timing.fps,batch=256;
                while (pixels[i].length<w*h) {
                    if (!SampleEye(text,layers[i],time,w,h,pixels[i],batch,false))
                        batch=Math.max(10,Math.floor(batch/2));
                }
            }
        } finally {
            temp.remove();
            if (active && active.layers && (!app.project.activeItem || app.project.activeItem.id!==active.id)) active.openInViewer();
        }
        var vote=EyeOrderVote(StereoMatches(pixels[0],pixels[1],w,h,0.30),w/h);
        votes+=Math.abs(vote);
        agree+=vote;
        frame++;
        var order=votes>=3 && Math.abs(agree)>=0.6*votes ? (agree>0 ? 1 : -1) : 0;
        return {done:frame===samples,order:order,percent:Math.round(100*frame/samples),label:"L/R "+frame+"/"+samples};
    }
    return {step:step};
}

function FindStereoOffset(left,right,center,guess,radius,subframe,events) {
    guess=Math.round(guess);
    var timing=StereoTiming(left,right,guess), fps=timing.fps;
    var minimum=guess-radius, maximum=guess+radius;
    var low=Math.max(0,-minimum);
    var high=Math.min(Math.floor(left.duration*fps+0.0001),
                      Math.floor(right.duration*fps+0.0001)-maximum)-1;
    var first=Math.max(low,Math.min(center-48,high-96));
    var last=Math.min(high,first+96);
    if (last-first<8) throw Error("Framebereich prüfen");
    var active=app.project.activeItem;
    var temp=app.project.items.addComp("ECS3D Sync",left.width,left.height,left.pixelAspect,
        Math.max(left.duration,right.duration),fps);
    try {
        var a=temp.layers.add(left), b=temp.layers.add(right);
        var probe=temp.layers.addText("ECS3D");
        var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
        return MotionOffset(MotionTrace(text,a,first,last,fps,events,"L"),
            MotionTrace(text,b,first+minimum,last+maximum,fps,events,"R"),minimum,subframe);
    } finally {
        temp.remove();
        if (!app.project.activeItem || app.project.activeItem.id!==active.id) active.openInViewer();
    }
}

function CopyStereoControl(control,name,source,time) {
    var slider=control.property("ADBE Effect Parade").addProperty("Slider Control");
    try {
        slider.name=name;
        var dest=slider.property(1);
        // Read the backing value even when the linked expression has lost its slider.
        if (!source.numKeys) dest.setValue(source.valueAtTime(time,true));
        for (var k=1;k<=source.numKeys;k++) {
            var incoming=source.keyInInterpolationType(k), outgoing=source.keyOutInterpolationType(k);
            if (incoming!==KeyframeInterpolationType.LINEAR || outgoing!==KeyframeInterpolationType.LINEAR)
                throw new Error(name+" enthält nichtlineare Schlüssel.");
            dest.setValueAtTime(source.keyTime(k),source.keyValue(k));
            dest.setInterpolationTypeAtKey(k,incoming,outgoing);
        }
        return dest;
    } catch (error) {
        slider.remove();
        throw error;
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
    // Older anaglyph outputs have no preview marker. Resolve their nested pair.
    if (stereo === comp && comp.numLayers) {
        var displayLayer = comp.layer(1), nested = displayLayer.source;
        if (nested && nested.layers && displayLayer.startTime === 0 &&
            displayLayer.property("ADBE Effect Parade").property("ECS3D Preview") &&
            nested.layer("Left") && nested.layer("Right")) stereo = nested;
    }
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
        var name="ECS3D "+ECS3DControls[id-1];
        var slider=controller.property("ADBE Effect Parade").property(name);
        if (slider) return slider.property(1);
        var source=property(id);
        var expected='comp('+JSON.stringify(controller.containingComp.name)+').layer("ECS3D Controls").effect('+JSON.stringify(name)+')(1)';
        if (!source.expression) return source;
        if (source.expression!==expected) throw new Error(controller.name+" / "+name);
        return CopyStereoControl(controller,name,source,comp.time);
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
                var dest=CopyStereoControl(control,name,source,time);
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
    RevealStereoProperties(owner,control);
    return owner.name+" / ECS3D Controls / Effects";
}

function RevealStereoProperties(comp,layer) {
    for (var j=1;j<=comp.numLayers;j++) comp.layer(j).selected=comp.layer(j).id===layer.id;
    app.run("anim.reveal",{kind:"keyframes"});
}

function RestoreStereoProperties(comp) {
    var target;
    try { target=AlignmentTarget(false); }
    catch (error) { return false; }
    var owner=target.controller || target.layer;
    if (target.needsSetup || owner.containingComp.id!==comp.id) return false;
    if (!target.controller && comp.name!=="CHD Stereo" &&
        (comp.comment || "").split("\n").indexOf("ECS3D.pair.v1")<0) return false;
    for (var id=1;id<=12;id++) {
        if (target.property(id).numKeys) {
            RevealStereoProperties(comp,owner);
            return true;
        }
    }
    return false;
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
// Clip possible crop centres against every transformed edge. Both views
// sample the same rectangle, so their relative disparity stays unchanged.
function SharedFrame(edges,cx,cy,preferredX) {
    function feasible(size) {
        var x=cx*(1-size), y=cy*(1-size);
        var polygon=[[-x,-y],[x,-y],[x,y],[-x,y]];
        for (var i=0;i<edges.length && polygon.length;i++) {
            var edge=edges[i], limit=edge[2]-size*edge[3], next=[];
            var a=polygon[polygon.length-1], da=limit-edge[0]*a[0]-edge[1]*a[1];
            for (var j=0;j<polygon.length;j++) {
                var b=polygon[j], db=limit-edge[0]*b[0]-edge[1]*b[1];
                if ((da<0)!==(db<0)) {
                    var t=da/(da-db);
                    next.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
                }
                if (db>=0) next.push(b);
                a=b;
                da=db;
            }
            polygon=next;
        }
        return polygon;
    }
    var low=0.25, high=1, best=feasible(low);
    if (!best.length) throw Error("Insufficient stereo overlap at 400% zoom.");
    if (feasible(1).length) return [100,0,0];
    for (var i=0;i<26;i++) {
        var mid=(low+high)/2, points=feasible(mid);
        if (points.length) { low=mid; best=points; }
        else high=mid;
    }
    // Among equally large crops prefer half the convergence and no vertical pan.
    var inside=true, nearest=Infinity, x=0,y=0;
    for (var j=0;j<best.length;j++) {
        var a=best[j], b=best[(j+1)%best.length], dx=b[0]-a[0], dy=b[1]-a[1];
        if (dx*(-a[1])-dy*(preferredX-a[0])<0) inside=false;
        var t=Clamp(((preferredX-a[0])*dx-a[1]*dy)/(dx*dx+dy*dy || 1),0,1);
        var px=a[0]+t*dx, py=a[1]+t*dy;
        var distance=(px-preferredX)*(px-preferredX)+py*py;
        if (distance<nearest) { nearest=distance; x=px; y=py; }
    }
    if (inside) { x=preferredX; y=0; }
    return [Math.ceil(10000/low)/100,50*x/cx,50*y/cy];
}

function AppendStereoEdges(edges,p,w,h,frame) {
    var cx=w/2, cy=h/2;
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
        var margin=distance<extent-0.000001 ? 2*Math.sqrt(dx*dx+dy*dy) : 0;
        edges.push([dy,-dx,distance-margin,extent]);
    }
}

function CropStereo(target,start,end,dynamic) {
    var right=target.layer, stereo=right.containingComp, step=stereo.frameDuration;
    var w=right.width, h=right.height, cx=w/2, cy=h/2;
    if (stereo.width!==2*w || stereo.height!==h) throw new Error("Beschnitt benötigt Side-by-Side Full.");
    var first=Math.round(Math.max(start,right.inPoint)/step);
    var limit=Math.round(Math.min(end,right.outPoint)/step);
    if (first>=limit) throw new Error("Leerer Beschnittbereich.");
    var props=[], edges=[], convergence=[0];
    for (var id=1;id<=6;id++) props.push(target.property(id));
    for (var frame=first;frame<limit;frame++) {
        var p=[];
        for (var k=0;k<6;k++) p.push(props[k].valueAtTime(frame*step,true));
        convergence.push(convergence[convergence.length-1]+p[5]);
        AppendStereoEdges(edges,p,w,h,frame);
    }
    var frames=[0], length=limit-first, framing=[], percent=100;
    if (dynamic) {
        var stride=Math.max(1,Math.round(1/step));
        for (var f=stride;f<length-1;f+=stride) frames.push(f);
    }
    if (length>1) frames.push(length-1);
    // Neighbouring rectangles both fit throughout their interpolation interval.
    // Interpolating zoom linearly only shrinks the interpolated source rectangle.
    for (var n=0;n<frames.length;n++) {
        var lo=frames[Math.max(0,n-1)], hi=frames[Math.min(frames.length-1,n+1)]+1;
        var preferred=(convergence[hi]-convergence[lo])/(2*(hi-lo));
        var rect=!dynamic && n ? framing[0] : SharedFrame(dynamic?edges.slice(4*lo,4*hi):edges,cx,cy,preferred);
        framing.push(rect);
        percent=Math.max(percent,rect[0]);
    }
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
        var crop=layer.effect("ECS3D Preview");
        // EffectCraft stores the parameter list inside each saved instance.
        if (crop.numProperties<7) {
            var oldZoom=crop.property(3), values=[];
            if (oldZoom.expressionEnabled || crop.property(1).numKeys || crop.property(1).value!==12)
                throw Error("Custom crop settings require manual migration.");
            var base=oldZoom.value;
            for (var k=1;k<=oldZoom.numKeys;k++) {
                if (oldZoom.keyInInterpolationType(k)!==KeyframeInterpolationType.LINEAR ||
                    oldZoom.keyOutInterpolationType(k)!==KeyframeInterpolationType.LINEAR)
                    throw Error("Only linear curves can be updated safely.");
                values.push([oldZoom.keyTime(k),oldZoom.keyValue(k)]);
            }
            var replacement=layer.property("ADBE Effect Parade").addProperty("ECS3D Preview");
            try {
                if (replacement.numProperties<7) throw Error("Update ECS3D Preview via Setup.");
                replacement.property(1).setValue(12);
                if (!values.length) replacement.property(3).setValue(base);
                for (var v=0;v<values.length;v++) {
                    replacement.property(3).setValueAtTime(values[v][0],values[v][1]);
                    replacement.property(3).setInterpolationTypeAtKey(v+1,KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
                }
                crop.remove();
            } catch (error) { replacement.remove(); throw error; }
            replacement.name="ECS3D Preview";
            crop=replacement;
        }
        function writeRange(prop,axis) {
            var points=[];
            if (first>0) points.push([first-1,prop.valueAtTime((first-1)*step,true)]);
            for (var i=0;i<frames.length;i++) points.push([first+frames[i],framing[i][axis]]);
            if (limit*step<stereo.duration-step/2) points.push([limit,prop.valueAtTime(limit*step,true)]);
            for (var n=prop.numKeys;n>=1;n--) {
                var f=Math.round(prop.keyTime(n)/step);
                if (f>=first && f<limit) prop.removeKey(n);
            }
            for (var t=0;t<points.length;t++) {
                var time=points[t][0]*step;
                prop.setValueAtTime(time,points[t][1]);
                prop.setInterpolationTypeAtKey(prop.nearestKeyIndex(time),KeyframeInterpolationType.LINEAR,KeyframeInterpolationType.LINEAR);
            }
        }
        writeRange(crop.property(3),0);
        writeRange(crop.property(6),1);
        writeRange(crop.property(7),2);
        layer.moveToBeginning();
        return percent;
    } catch (error) {
        if (created) layer.remove();
        throw error;
    } finally { app.endUndoGroup(); }
}

function ExistingLocalMatch(layer) {
    var effects = layer.property("ADBE Effect Parade");
    return effects.property("ECS3D Local Match") || effects.property("ECS3D Local Match Native");
}

function AddLocalMatch(right, start, end, created, backend) {
    var name = backend === "native" ? "ECS3D Local Match Native" : "ECS3D Local Match";
    var stereo = right.containingComp, ranges = [];
    if (stereo.width !== 2 * right.width || stereo.height !== right.height)
        throw new Error("Lokaler Abgleich benötigt Side-by-Side Full mit Left links und Right rechts.");
    for (var i = 1; i <= stereo.numLayers; i++) {
        var layer = stereo.layer(i);
        if (!layer.adjustmentLayer || layer.outPoint <= start || layer.inPoint >= end) continue;
        var effect = ExistingLocalMatch(layer);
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
                throw new Error(backend === "native" ? "ECS3D Local Match Native: µGulp installNative → Effect > Scan for Effect Helpers" :
                    "ECS3D Local Match fehlt. µGulp-Einrichtung ausführen und EffectCraft neu starten.");
        }
        start = Math.max(start, ranges[j][1]);
    }
    if (created.length && stereo.name !== "CHD Stereo") right.selected = true;
}

function ApplyAlignment(data, scope, customStart, customEnd, selection, mode, storeAnalysis, localMatch, protect) {
    var created = [];
    app.beginUndoGroup("ECS3D Align");
    try {
        return WriteAlignment(data,scope,customStart,customEnd,selection,mode,storeAnalysis,localMatch,created,protect);
    } catch (error) {
        while (created.length) created.pop().remove();
        throw error;
    } finally {
        app.endUndoGroup();
    }
}

function WriteAlignment(data, scope, customStart, customEnd, selection, mode, storeAnalysis, localMatch, created, protect) {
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
    if (localMatch) AddLocalMatch(layer, start, end, created, localMatch);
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
    var protectedCurves=mode==="replace" && protect
        ? AutomaticCurves(ProjectAnalysis(layer)) : null;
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
        var protectedTimes={}, reference=protectedCurves && id<=12 ? protectedCurves[id] || [] : null;
        var referenceIndex=reference ? reference.length-1 : -1;
        for (var k = prop.numKeys; k >= 1; k--) {
            if (prop.keyInInterpolationType(k) !== linear || prop.keyOutInterpolationType(k) !== linear) {
                throw new Error("Only linear curves can be updated safely.");
            }
            if (mode === "replace" && _Inside(prop.keyTime(k))) {
                if (reference) {
                    var sourceTime=prop.keyTime(k)-layer.startTime;
                    while (referenceIndex>=0 && reference[referenceIndex][0]>sourceTime+epsilon) referenceIndex--;
                    var original=reference[referenceIndex];
                    if (!original || Math.abs(original[0]-sourceTime)>epsilon ||
                        Math.abs(original[1]-prop.keyValue(k))>0.00001) {
                        protectedTimes[k]=true;
                        continue;
                    }
                }
                plan.remove.push(k);
            }
        }
        if (limited && mode !== "single") {
            var guards = [start - step, end];
            for (var g = 0; g < guards.length; g++) {
                var guard = guards[g];
                if (guard >= owner.inPoint - epsilon && guard < owner.outPoint - epsilon && !_HasKey(prop, guard)) plan.add.push([guard, prop.valueAtTime(guard, true)]);
            }
        }
        var guardCount = plan.add.length;
        if (mode === "offset") {
            var delta = keys[0][id];
            if (start<=owner.inPoint+epsilon && end>=owner.outPoint-epsilon) {
                // Translate the entire curve in place, including keys outside a trimmed layer.
                plan.values=[];
                for (var n=0;n<Math.max(1,prop.numKeys);n++) {
                    var shiftedValue=(prop.numKeys ? prop.keyValue(n+1) : prop.value)+delta;
                    if (data.bounds && (shiftedValue<data.bounds[0] || shiftedValue>data.bounds[1]))
                        throw Error("Offset exceeds slider limits.");
                    plan.values.push(shiftedValue);
                }
                plans.push(plan);
                continue;
            }
            var timesToShift = [start];
            for (var keyIndex=1;keyIndex<=prop.numKeys;keyIndex++) {
                var keyTime=prop.keyTime(keyIndex);
                if (_Inside(keyTime) && keyTime>start+epsilon) timesToShift.push(keyTime);
            }
            if (end-step>start+epsilon && !_HasKey(prop,end-step)) timesToShift.push(end-step);
            for (var index=0;index<timesToShift.length;index++) {
                var at=timesToShift[index], shifted=prop.valueAtTime(at,true)+delta;
                if (data.bounds && (shifted<data.bounds[0] || shifted>data.bounds[1]))
                    throw Error("Offset exceeds slider limits.");
                plan.add.push([at,shifted]);
            }
            plans.push(plan);
            continue;
        }
        if (mode === "point" || mode === "single") {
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
            if (reference && _HasKey(prop,times[t]) && protectedTimes[prop.nearestKeyIndex(times[t])]) continue;
            if (mode === "replace" || !_HasKey(prop, times[t])) {
                plan.add.push([times[t], _Sample(times[t], id)]);
            }
        }
        if (plan.add.length > (limited ? guardCount : 0)) plans.push(plan);
    }
    for (var p = 0; p < plans.length; p++) {
            var edit = plans[p];
            if (edit.values) {
                if (!edit.prop.numKeys) edit.prop.setValue(edit.values[0]);
                else for (var k=0;k<edit.values.length;k++) edit.prop.setValueAtKey(k+1,edit.values[k]);
                continue;
            }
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

function StereoMatches(left, right, w, h, horizontalRange) {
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
        var rx=Math.ceil(w*(horizontalRange || 0.15)), ry=Math.ceil(w*0.05);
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
// The caller defines fitness and admissible transforms. Keep the incumbent
// even if every proposed mutation violates a constraint.
function SearchGeometry(initial,genes,spread,low,high,evaluate,limit) {
    var seed=initial.key, population=[initial];
    function rank(a,b) { return a.fitness-b.fitness; }
    var state = 42;
    function random() {
        state = state * 16807 % 2147483647;
        return state / 2147483647;
    }
    var generation = 0;
    var stagnant=0, checkpoint=initial.fitness;
    while (genes.length && generation<limit && stagnant<60 && !population[0].done) {
        var next = population.slice(0, 5);
        var radius = Math.pow(0.985, generation);
        while (next.length < 16) {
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
        if (checkpoint-population[0].fitness>0.0001) {
            checkpoint=population[0].fitness;
            stagnant=0;
        } else stagnant++;
        generation++;
    }
    return {best:population[0],generations:generation};
}

function EvolveStereo(seed, points, width, enabled, error) {
    function evaluate(key) {
        var sum = 0;
        var weight=0;
        for (var i=0;i<points.length;i++) {
            var importance=points[i].manual ? 4 : 1;
            sum+=importance*Math.abs(error(points[i],key));
            weight+=importance;
        }
        var distortion=Math.abs(key[3]-1)+0.25*(Math.abs(key[4])+Math.abs(key[5]));
        return {key:key, vertical:sum/weight, done:sum/weight<=0.15, fitness:sum/weight+Math.min(0.1,0.004*width*distortion)};
    }
    var genes = [];
    for (var id = 1; id <= 5; id++) if (enabled(id)) genes.push(id);
    var initial = evaluate(seed);
    var spread = [0, 0.5, width / 200, 0.015, 0.025, 0.025];
    var low = [0, -10, -width*0.12, 0.85, -0.2, -0.2];
    var high = [0, 10, width*0.12, 1.15, 0.2, 0.2];
    var search=SearchGeometry(initial,genes,spread,low,high,evaluate,500);
    var generation=search.generations;
    var best=search.best;
    if (genes.length) {
        var refined=evaluate(RefineGeometry(best.key,points,width,genes,low,high));
        if (refined.fitness<best.fitness && SafeSmoothing(points,best.key,refined.key,width)) best=refined;
    }
    return {key:best.key, generations:generation,
        beforePx:initial.vertical, afterPx:best.vertical};
}

// Damped least squares for the script path. Scale each diagonal by its
// own curvature because degrees, pixels and perspective have different units.
function RefineGeometry(key,points,width,axes,low,high) {
    function loss(k) {
        var total=0;
        for (var i=0;i<points.length;i++) {
            var e=VerticalError(points[i],k,width);
            total+=(points[i].manual?4:1)*Math.sqrt(0.01+e*e);
        }
        return total;
    }
    var best=loss(key), damping=0.001;
    for (var step=0;step<20 && damping<=1e6;step++) {
        var matrix=[[],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],[0,0,0,0,0,0,0],
            [0,0,0,0,0,0,0],[0,0,0,0,0,0,0]];
        var angle=key[1]*Math.PI/180, sin=Math.sin(angle), cos=Math.cos(angle);
        for (var n=0;n<points.length;n++) {
            var p=points[n], d=1+key[4]*p.x+key[5]*p.y;
            var y=width*(sin*p.x+cos*p.y), predicted=(key[3]*y+key[2])/d;
            var error=predicted-width*p.target;
            var jac=[0,width*key[3]*(cos*p.x-sin*p.y)*Math.PI/(180*d),
                1/d,y/d,-predicted*p.x/d,-predicted*p.y/d];
            var weight=(p.manual?4:1)/Math.sqrt(0.01+error*error);
            for (var i=0;i<axes.length;i++) {
                var row=matrix[axes[i]], factor=weight*jac[axes[i]];
                for (var j=0;j<axes.length;j++) row[axes[j]]+=factor*jac[axes[j]];
                row[6]-=factor*error;
            }
        }
        for (var i=0;i<axes.length;i++) {
            var id=axes[i];
            matrix[id][id]=matrix[id][id]*(1+damping)+1e-8;
        }
        for (var i=0;i<axes.length;i++) {
            var id=axes[i], pivot=matrix[id], divisor=pivot[id];
            for (var col=1;col<=6;col++) pivot[col]/=divisor;
            for (var j=0;j<axes.length;j++) {
                if (i===j) continue;
                var row=matrix[axes[j]], multiplier=row[id];
                for (var col=1;col<=6;col++) row[col]-=multiplier*pivot[col];
            }
        }
        var candidate=key.slice();
        for (var i=0;i<axes.length;i++) {
            var id=axes[i];
            candidate[id]=Clamp(key[id]+matrix[id][6],low[id],high[id]);
        }
        var value=loss(candidate);
        if (!(value<best)) { damping*=10; continue; }
        key=candidate;
        if (best-value<1e-9) break;
        best=value;
        damping=Math.max(1e-8,damping/3);
    }
    return key;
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

function HeightStats(points,key,width) {
    if (!points.length) return null;
    var total=0;
    var errors=points.map(function(p){
        var error=Math.abs(VerticalError(p,key,width));
        total+=error;
        return error;
    });
    return {mean:total/errors.length,median:Quantile(errors,0.5),p95:Quantile(errors,0.95)};
}

function SafeSmoothing(points,current,candidate,width) {
    if (!points.length) return true;
    return WithinHeightBudget(points,HeightStats(points,current,width),candidate,width);
}

function WithinHeightBudget(points,before,candidate,width) {
    if (!points.length) return true;
    var after=HeightStats(points,candidate,width);
    return after.mean<=before.mean+0.25 && after.median<=before.median+0.25 &&
        (points.length<20 || after.p95<=before.p95+0.25);
}

// Compare nested models on points excluded from the fit. Prefer the simpler
// correction when a more flexible transform buys less than 0.05 pixels.
function ValidateGeometry(fit,initial,editable,validation,width) {
    if (validation.length<5) return "unchecked";
    var best=initial.slice(), label="original", score=HeightStats(validation,best,width);
    function consider(candidate,name) {
        var next=HeightStats(validation,candidate,width);
        if (next.mean+0.05>=score.mean || next.median>score.median+0.05) return;
        if (validation.length>=20 && next.p95>score.p95+0.25) return;
        best=candidate;
        score=next;
        label=name;
    }
    function recenter(candidate,name) {
        if (editable.indexOf(2)<0) return;
        // Convert the residual back to translation before perspective division.
        // Fit on training points only. Reserve validation points for model selection.
        var offsets=fit.good.map(function(p){
            return VerticalError(p,candidate,width)*(1+candidate[4]*p.x+candidate[5]*p.y);
        });
        var shifted=candidate.slice();
        shifted[2]-=Quantile(offsets,0.5);
        consider(shifted,name);
    }
    recenter(initial,"height");
    for (var limit=2;limit<=5;limit++) {
        if (limit===4) continue;
        var candidate=initial.slice();
        for (var id=1;id<=limit;id++) candidate[id]=fit.key[id];
        var name=limit===2 ? "rigid" : limit===3 ? "scale" : "projective";
        consider(candidate,name);
        recenter(candidate,name+"+height");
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
    // Establish the vertical fit before the shared stereo refinement.
    function error(p,k) {
        return VerticalError(p,k,width);
    }
    function loss(k) {
        var sum=0;
        for (var i=0;i<pairs.length;i++) {
            var e=error(pairs[i],k);
            sum+=(pairs[i].manual ? 4 : 1)*Math.log(1+e*e/9);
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
    var axes=[];
    for (var id=1;id<=5;id++) if (enabled(id)) axes.push(id);
    if (axes.length) {
        var numerical=RefineGeometry(initial,pairs,width,axes,
            [0,-10,-width*0.12,0.85,-0.2,-0.2],[0,10,width*0.12,1.15,0.2,0.2]);
        if (loss(numerical)<best) key=numerical;
    }
    var errors=[], good=[];
    for (var i=0;i<pairs.length;i++) errors.push(Math.abs(error(pairs[i],key)));
    var residual=median(errors);
    if (residual>width*0.005) throw new Error("Unsichere Justage: "+residual.toFixed(1)+" px");
    for (var i=0;i<pairs.length;i++) {
        if (pairs[i].manual || Math.abs(error(pairs[i],key))<=Math.max(3,residual*3)) good.push(pairs[i]);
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
        beforePx:before/good.length,seedPx:evolution.beforePx,afterPx:MeanError(good,key,width)};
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

// Relative weights for temporal continuity, crop, depth limits, window edges
// and horizontal shape. The vertical residual is always measured in pixels.
var stereoGoals=[
    [1,1,1,1,1],[4,3,1,1,1],[0.2,0.2,0.5,0.5,0.5],
    [1,6,1,1,3],[2,1,5,5,1],[1,1,0.4,0.3,2]
];
function GoalWeights(options) {
    return options.weights || stereoGoals[options.goal || 0] || stereoGoals[0];
}

function RefineStereoBalance(fit,validation,editable,width,height,options,previous,priorDepth,elapsed,focus) {
    var axes=editable.filter(function(id){return id>=1 && id<=5;});
    if (!axes.length || !fit.good.length) return;
    var original=fit.key.slice(), best=original;
    var weights=GoalWeights(options);
    var depthEditable=editable.indexOf(6)>=0;
    var continuity=previous && elapsed>0 ? Math.exp(-elapsed/2) : 0;
    var neutral=[0,0,0,1,0,0,0];
    function project(p,k) {
        var angle=k[1]*Math.PI/180;
        return k[3]*(Math.cos(angle)*p.x-Math.sin(angle)*p.y)/(1+k[4]*p.x+k[5]*p.y);
    }
    function score(candidate) {
        // DepthAt writes convergence. Evaluate on a copy so the final shift is applied once.
        var k=candidate.slice();
        var depth=DepthAt(fit.good,k,width,options,depthEditable,priorDepth,elapsed,focus);
        var edges=[],zoom;
        try {
            AppendStereoEdges(edges,k.slice(1,7),width,height,0);
            zoom=SharedFrame(edges,width/2,height/2,k[6]/2)[0];
        } catch (error) { return Infinity; }
        var change=0, motion=0;
        for (var i=0;i<fit.good.length;i++) {
            var p=fit.good[i], x=project(p,k);
            // Penalize changes to measured disparity, independent of the convergence offset.
            change+=Math.abs(x-p.x);
            if (continuity) {
                motion+=Math.abs(x-project(p,previous)+(k[6]-previous[6])/width);
                motion+=Math.abs(VerticalError(p,k,width)-VerticalError(p,previous,width))/width;
            }
        }
        var overflow=Math.max(0,-options.front-depth.front)+Math.max(0,depth.back-options.back);
        var distortion=Math.abs(k[3]-1)+0.25*(Math.abs(k[4])+Math.abs(k[5]));
        // Convert normalized penalties to pixels. Vertical accuracy remains the primary term.
        return MeanError(fit.good,k,width)+width*(
            (0.018*weights[4]*change+0.09*weights[0]*continuity*motion)/fit.good.length+
            0.004*distortion+0.006*weights[1]*(1-100/zoom)+0.035*weights[2]*overflow/100+0.012*weights[3]*depth.edgeRisk/100);
    }
    var bestScore=score(original);
    var fittedStats=HeightStats(fit.good,original,width);
    var controlStats=HeightStats(validation,original,width);
    function acceptable(candidate) {
        return WithinHeightBudget(fit.good,fittedStats,candidate,width) &&
            WithinHeightBudget(validation,controlStats,candidate,width);
    }
    function consider(target,amount,axis) {
        var candidate=best.slice(), changed=false;
        for (var i=0;i<axes.length;i++) {
            var id=axes[i];
            if (axis && id!==axis) continue;
            candidate[id]+=amount*(target[id]-candidate[id]);
            if (candidate[id]!==best[id]) changed=true;
        }
        if (!changed || !acceptable(candidate)) return;
        var value=score(candidate);
        if (value<bestScore) {best=candidate;bestScore=value;}
    }
    // Try coupled and individual reductions. Always compare errors with the original fit.
    for (var amount=1;amount>=0.03125;amount/=2) {
        for (var j=-1;j<axes.length;j++) {
            consider(neutral,amount,axes[j]);
            if (continuity) consider(previous,amount,axes[j]);
        }
    }
    // Explore coupled changes near the accepted solution. The score includes
    // crop, depth, edge risk and continuity, so it need not be differentiable.
    if (isFinite(bestScore)) {
        var spread=[0,12/width,0.2,0.5/width,1/width,1/width];
        var low=[0,-10,-width*0.12,0.85,-0.2,-0.2];
        var high=[0,10,width*0.12,1.15,0.2,0.2];
        var evaluate=function(candidate){
            var fitness=Infinity;
            if (acceptable(candidate)) fitness=score(candidate);
            return {key:candidate,fitness:fitness};
        };
        var search=SearchGeometry({key:best,fitness:bestScore},axes,spread,low,high,evaluate,5);
        best=search.best.key;
    }
    fit.key=best;
}

// Positive disparity (right minus left) is behind the screen.
function DepthAt(points, key, width, options, editable, previous, elapsed, focus) {
    var angle=key[1]*Math.PI/180, disparities=[], samples=[];
    for (var i=0; i<points.length; i++) {
        var p=points[i];
        var projected=key[3]*(Math.cos(angle)*p.x-Math.sin(angle)*p.y)/(1+key[4]*p.x+key[5]*p.y);
        var disparity=100*(projected-p.leftX);
        disparities.push(disparity);
        var dx=p.leftX+0.5-focus[0], dy=p.target-focus[1];
        samples.push({x:p.leftX+0.5,y:p.target,disparity:disparity,distance:dx*dx+dy*dy});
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
            var prior=previous.baseShift===undefined ? previous.shift : previous.baseShift;
            desired=prior+blend*(desired-prior);
        }
        if (options.mode===1) {
            // Within the budget prefer less horizontal crop and smaller jumps.
            // If the interval is inverted, keep the weighted compromise between its ends.
            if (low<=high) {
                var continuity=previous && options.smooth>0 && elapsed>0 ? 0.15*Math.exp(-elapsed/2) : 0;
                desired=(desired+continuity*(continuity ? prior : 0))/(1.04+continuity);
            }
            shift=Clamp(desired,Math.min(low,high),Math.max(low,high));
        } else shift=desired;
        if (options.mode===2) shift=Math.max(shift,-near);
        var baseShift=shift;
        shift+=options.offset || 0;
        key[6]=width*shift/100;
    }
    var edge=false, edgeRisk=0, bins=[], regions=[], front=near+shift, back=far+shift;
    for (var i=0;i<17;i++) bins.push(0);
    var limit=Math.max(0.01,options.front,options.back,Math.abs(front),Math.abs(back));
    for (var i=0;i<samples.length;i++) {
        var s=samples[i], d=s.disparity+shift;
        bins[Clamp(Math.round(8+8*d/limit),0,16)]++;
        var distance=Math.min(s.x+d/100,1-s.x);
        if (d<0 && distance<0.1) {
            edge=true;
            var side=s.x<0.5?"L":"R", region=null;
            for (var j=0;j<regions.length;j++) {
                var r=regions[j];
                if (r.side===side && Math.abs(r.y-s.y)<0.06 && Math.abs(r.depth-d)<1) {
                    region=r;
                    break;
                }
            }
            if (!region) {
                region={side:side,y:s.y,depth:d,count:0};
                regions.push(region);
            }
            region.count++;
            region.y+=(s.y-region.y)/region.count;
            region.depth+=(d-region.depth)/region.count;
            edgeRisk=Math.max(edgeRisk,-d*Clamp(1-distance/0.1,0,1));
        }
    }
    return {front:front,back:back,shift:shift,baseShift:baseShift===undefined ? shift : baseShift,bins:bins,limit:limit,edge:edge,edgeRisk:edgeRisk,regions:regions,
        exceeded:front < -options.front-0.001 || back > options.back+0.001,
        mask:Clamp(-front,0,10)};
}

// Associate nearby edge clusters across consecutive measurements. IDs
// describe a risk region, not the identity of a person or object.
function TrackEdgeRegions(quality) {
    var previous=[], nextId=1;
    for (var i=0;i<quality.length;i++) {
        var q=quality[i], current=q.depth && q.depth.regions || [], used={};
        if (q.cut) previous=[];
        for (var j=0;j<current.length;j++) {
            var region=current[j], best=1, id=0;
            for (var k=0;k<previous.length;k++) {
                var prior=previous[k];
                if (prior.side!==region.side || used[prior.id]) continue;
                var distance=Math.abs(prior.y-region.y)/0.12+Math.abs(prior.depth-region.depth)/2;
                if (distance<best) {best=distance;id=prior.id;}
            }
            region.id=id || nextId++;
            used[region.id]=true;
        }
        previous=current;
    }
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
    var bytes=[], total=12, batch=1024,headerRetries=0;
    function uint32(i) {
        return (bytes[i] | bytes[i+1]<<8 | bytes[i+2]<<16 | bytes[i+3]<<24)>>>0;
    }
    while (bytes.length<total) {
        var first=bytes.length/3, end=Math.min(first+batch,Math.ceil(total/3));
        // A cold render can exceed the expression budget. Change the expression
        // on retry so the host evaluates the header again instead of reusing an error.
        text.expression='/* ECS3D '+headerRetries+' */var a=[],l=thisComp.layer(2);for(var i='+first+';i<'+end+';i++){'+
            'var p=l.sampleImage([2*(i%'+columns+')+1,2*Math.floor(i/'+columns+')+1],[0.5,0.5],true,time);'+
            'for(var k=0;k<3;k++)a.push(Math.round(p[k]*255));}a.join(",")';
        var part=text.valueAtTime(time,false).text.split(",");
        if (part.length!==(end-first)*3) {
            if (!first && headerRetries<1) { headerRetries++; continue; }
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
        gridWidth:w,coarsePairs:fields[2],generations:fields[3],seedPx:fields[4]};
}

function CopyAnalysisLens(lens,layer,time) {
    if (!lens || !lens.enabled) return;
    // Evaluate each eye at the requested time, including animated optical centres.
    // Unknown third-party effects must use the original layer via the JSX sampler.
    if (lens.matchName!=="ADBE Optics Compensation" && lens.matchName!=="ec.distort.cclens")
        throw new Error("ECS3D Lens: JSX");
    var effectName=lens.matchName==="ec.distort.cclens" ? "Lens Distortion" : "Optics Compensation";
    var copy=layer.property("ADBE Effect Parade").addProperty(effectName);
    if (!copy || copy.matchName!==lens.matchName || copy.numProperties!==lens.numProperties)
        throw new Error("ECS3D Lens: JSX");
    for (var i=1;i<=lens.numProperties;i++)
        copy.property(i).setValue(lens.property(i).valueAtTime(time,false));
}

function AnalyzeWasm(left,right,time,initial,editable,fine,scale,inspect) {
    scale=scale || 1;
    var stereo=right.containingComp, w=right.width*scale, h=right.height*scale, input=null, reader=null;
    var active=app.project.activeItem, eyes=[left,right];
    try {
        input=app.project.items.addComp("ECS3D Analysis Input",2*w,h,1,stereo.duration,1/stereo.frameDuration);
        for (var i=0;i<2;i++) {
            var eye=eyes[i], lens=eye.property("ADBE Effect Parade").property("ECS3D Lens");
            if (!eye.source || eye.timeRemapEnabled || Math.abs(eye.stretch-100)>0.0001)
                throw new Error("Zeitabbildung benötigt JSX.");
            var layer=input.layers.add(eye.source);
            layer.startTime=eye.startTime;
            CopyAnalysisLens(lens,layer,time);
            if (scale!==1) layer.transform.scale.setValue([100*scale,100*scale]);
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([(i+0.5)*w,h/2]);
        }
        reader=app.project.items.addComp("ECS3D Analysis Readback",2*w,h,1,stereo.duration,1/stereo.frameDuration);
        var source=reader.layers.add(input);
        var effect=source.property("ADBE Effect Parade").addProperty("ECS3D Analysis");
        if (!effect) throw new Error("ECS3D Analysis fehlt.");
        var mask=0;
        for (var j=0;j<editable.length;j++) mask|=1<<(editable[j]-1);
        effect.property(1).setValue(fine ? 1 : 0);
        effect.property(2).setValue(inspect ? 4096 : mask);
        for (var id=1;id<=12;id++) effect.property(id+2).setValue(initial[id]*(id===2 || id===6 ? scale : 1));
        var probe=reader.layers.addText("ECS3D");
        var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
        var fit;
        try { fit=ReadAnalysisPacket(text,time,w); }
        catch (error) {
            // A bad frame should not disable WASM for the rest of the shot.
            var failure=new Error(String(error.message || error));
            failure.retryNextFrame=true;
            throw failure;
        }
        fit.key[2]/=scale;
        fit.key[6]/=scale;
        fit.seedPx/=scale;
        fit.scale=scale;
        for (var k=1;k<=12;k++) if (editable.indexOf(k)<0) fit.key[k]=initial[k];
        fit.beforePx=MeanError(fit.good,initial,right.width);
        fit.afterPx=MeanError(fit.good,fit.key,right.width);
        return fit;
    } finally {
        if (reader) reader.remove();
        if (input) input.remove();
        if (!app.project.activeItem || app.project.activeItem.id!==active.id) active.openInViewer();
    }
}

// Sample the rendered SBS pair independently of the saved alignment keys.
// Input and output have separate validation sets because crop changes visibility.
function MeasureStereoOutput(target,time,compareInput) {
    var pair=target.layer.containingComp, width=pair.width/2;
    if (width!==target.layer.width) throw Error("Open the stereo pair or anaglyph preview.");
    var scale=width>=1280 && width%2===0 && pair.height%2===0 ? 0.5 : 1;
    var identity=[0,0,0,1,0,0,0,1,1,1,0,0,0];
    function measure(left,right) {
        var fit=AnalyzeWasm(left,right,time,identity,[],true,scale,true);
        if (fit.gridWidth!==144) throw Error("Update ECS3D Analysis to 0.5.0 or later.");
        var stats=HeightStats(fit.good,identity,width);
        if (!stats) throw Error("No independent matches.");
        stats.count=fit.good.length;
        return stats;
    }
    var result={scale:scale}, probe=null, eyes=[];
    if (compareInput) {
        try {result.before=measure(pair.layer("Left"),target.layer);}
        catch (error) {result.inputError=String(error);}
    }
    try {
        probe=app.project.items.addComp("ECS3D Output Check",width,pair.height,
            pair.pixelAspect,pair.duration,1/pair.frameDuration);
        for (var i=0;i<2;i++) {
            var eye=app.project.items.addComp("ECS3D Check "+i,width,pair.height,
                pair.pixelAspect,pair.duration,1/pair.frameDuration);
            eyes.push(eye);
            eye.layers.add(pair).transform.position.setValue([i?0:width,pair.height/2]);
        }
        result.after=measure(probe.layers.add(eyes[0]),probe.layers.add(eyes[1]));
        return result;
    } finally {
        if (probe) probe.remove();
        for (var n=0;n<eyes.length;n++) eyes[n].remove();
        target.comp.openInViewer();
    }
}

function OutputStatsText(stats) {
    return "n="+stats.count+" · P50 "+stats.median.toFixed(2)+" · P95 "+stats.p95.toFixed(2)+
        " · Ø "+stats.mean.toFixed(2)+" px";
}

function StartOutputCheck(target,range,seconds,show) {
    var dt=target.layer.containingComp.frameDuration;
    var first=Math.max(0,Math.ceil(range[0]/dt-0.000001));
    var end=Math.ceil(Math.min(range[1],target.layer.containingComp.duration)/dt-0.000001);
    if (!(seconds>0) || !isFinite(seconds) || !(end>first)) throw Error("Check range and interval.");
    var stride=Math.max(1,Math.round(seconds/dt)), frame=first;
    var total=Math.ceil((end-1-first)/stride)+1, lines=[], worst=null, valid=0;
    return {step:function(){
        var line="#"+frame+"  ";
        try {
            var sample=MeasureStereoOutput(target,frame*dt,true);
            line+=(sample.before ? OutputStatsText(sample.before) : "— ("+sample.inputError+")")+
                " → "+OutputStatsText(sample.after)+"  ["+(100*sample.scale)+" %]";
            valid++;
            if (!worst || sample.after.p95>worst.p95) worst={frame:frame,time:frame*dt,p95:sample.after.p95};
        } catch (error) {line+=String(error);}
        lines.push(line);
        var summary=valid+"/"+lines.length+" · "+(worst ? "max P95 "+worst.p95.toFixed(2)+" px (#"+worst.frame+")" : "—");
        show(lines,worst);
        if (frame===end-1) return {done:true,outputSummary:summary,valid:valid};
        frame=Math.min(frame+stride,end-1);
        return {done:false,percent:Math.floor(100*lines.length/total),label:summary};
    }};
}

// Simultaneous neighbour updates penalize changes in velocity on irregular time grids.
// Compare every pass with the measured baseline, so error allowances cannot accumulate.
// Each gene mixes an entire parameter curve with its smoothed alternative.
// Evaluate all frames of one shot together. Never interpolate across a cut.
function EvolveShot(result,samples,width,options,baseline,filtered,start,end) {
    if (end-start<3) return;
    var weights=GoalWeights(options);
    var genes=[], spread=[], low=[], high=[];
    for (var axis=1;axis<=5;axis++) {
        var changes=false;
        for (var i=start;i<end;i++) if (baseline[i][axis]!==filtered[i][axis]) changes=true;
        if (changes) genes.push(axis);
        spread[axis]=0.5;
        low[axis]=0;
        high[axis]=1;
    }
    if (!genes.length) return;
    function blend(i,mix) {
        var k=baseline[i].slice();
        for (var j=0;j<genes.length;j++) {
            var id=genes[j];
            k[id]+=mix[id]*(filtered[i][id]-k[id]);
        }
        return k;
    }
    var controls=samples.slice(start,end).map(function(sample,j){
        return [HeightStats(sample.points,baseline[start+j],width),
            HeightStats(sample.validation,baseline[start+j],width)];
    });
    function evaluate(mix) {
        var cost=0, previous=null, velocity=null, priorDepth=null;
        for (var i=start;i<end;i++) {
            var k=blend(i,mix), sample=samples[i], limits=controls[i-start];
            if (!WithinHeightBudget(sample.points,limits[0],k,width) ||
                !WithinHeightBudget(sample.validation,limits[1],k,width))
                return {key:mix,fitness:Infinity};
            var dt=previous ? Math.max(0.001,k[0]-previous[0]) : 0;
            var depth=DepthAt(sample.points,k,width,options,result.automaticIds[i].indexOf(6)>=0,
                priorDepth,dt,sample.focus);
            cost+=MeanError(sample.points,k,width)+width*0.00012*weights[3]*depth.edgeRisk;
            cost+=width*0.00035*weights[2]*(Math.max(0,-options.front-depth.front)+Math.max(0,depth.back-options.back));
            var scale=[0,width*Math.PI/360,1,width/2,width/4,width/4,1];
            var crop=Math.abs(k[1])*scale[1]+Math.abs(k[2])+Math.abs(k[3]-1)*width+
                (Math.abs(k[4])+Math.abs(k[5]))*width/4+Math.abs(k[6])/2;
            cost+=0.006*weights[1]*crop;
            if (previous) {
                var speed=[];
                for (var id=1;id<=6;id++) {
                    speed[id]=(k[id]-previous[id])*scale[id]/dt;
                    if (velocity) cost+=0.12*weights[0]*Math.abs(speed[id]-velocity[id]);
                }
                velocity=speed;
            }
            previous=k;
            priorDepth=depth;
        }
        return {key:mix,fitness:cost};
    }
    var raw=evaluate([0,0,0,0,0,0]), smooth=evaluate([0,1,1,1,1,1]);
    var initial=smooth.fitness<raw.fitness?smooth:raw;
    var winner=SearchGeometry(initial,genes,spread,low,high,evaluate,5).best;
    for (var i=start;i<end;i++) result.keys[i]=blend(i,winner.key);
}

// Invert the renderer's radial and tangential sampling map for measured points.
// Coordinates are in eye widths relative to the optical centre.
function LensPoint(x,y,model,aspect) {
    var cx=model[1]/100, cy=model[2]*aspect/100;
    var u=2*(x-cx), v=2*(y-cy), a=u, b=v;
    var p=model[3]/100, q=model[4]/100;
    for (var i=0;i<5;i++) {
        var r=a*a+b*b;
        var next=u-2*p*a*b-q*(r+2*a*a);
        b=v-p*(r+2*b*b)-2*q*a*b;
        a=next;
    }
    var scale=1-model[0]*(a*a+b*b)/100;
    if (scale<0.05) return null;
    return [cx+a/(2*Math.sqrt(scale)),cy+b/(2*Math.sqrt(scale))];
}

// Compare lens models across frames. Refit the nuisance stereo transform on
// training matches for each frame, then rank lens models on separate points.
function EstimateOptics(saved,width,height) {
    var sets=[], aspect=height/width;
    for (var i=0;i<saved.quality.length;i+=Math.max(1,Math.ceil(saved.quality.length/6))) {
        var refs=saved.quality[i].references || [];
        if (refs.length>=25) sets.push(refs.filter(function(_,j){return j%Math.ceil(refs.length/64)===0;}));
    }
    if (!sets.length) throw Error("Need at least 25 reference pairs");
    function score(values) {
        var left=values.slice(0,5), right=values.slice(5), total=0;
        for (var i=0;i<sets.length;i++) {
            var train=[], test=[];
            for (var j=0;j<sets[i].length;j++) {
                var r=sets[i][j], a=LensPoint(r[0],r[1],left,aspect), b=LensPoint(r[2],r[3],right,aspect);
                if (!a || !b) return Infinity;
                (j%4?train:test).push({x:b[0],y:b[1],target:a[1]});
            }
            var k=RefineGeometry([0,0,0,1,0,0],train,width,[1,2,3,4,5],
                [0,-10,-width*0.12,0.85,-0.2,-0.2],[0,10,width*0.12,1.15,0.2,0.2]);
            total+=MeanError(test,k,width);
        }
        var penalty=0;
        for (var n=0;n<values.length;n++) penalty+=Math.abs(values[n])*[0.001,0.003,0.003,0.03,0.03][n%5];
        return total/sets.length+penalty;
    }
    var model=[0,0,0,0,0,0,0,0,0,0], before=score(model), best=before;
    for (var pass=0;pass<4;pass++) {
        // Try shared radial changes first, then independent optical parameters.
        for (var axis=-1;axis<10;axis++) {
            var id=Math.max(0,axis), type=id%5, base=model.slice();
            var step=[32,4,4,0.5,0.5][type]/Math.pow(2,pass);
            var limit=[95,20,20,5,5][type];
            for (var sign=-1;sign<=1;sign+=2) {
                var candidate=base.slice();
                candidate[id]=Clamp(base[id]+sign*step,type===0?0:-limit,limit);
                if (axis===-1) candidate[5]=candidate[0];
                var value=score(candidate);
                if (value<best) {best=value;model=candidate;}
            }
        }
    }
    return {model:model,before:before,after:best,frames:sets.length};
}

function BalanceTimeline(result, samples, width, options) {
    var keys=result.keys, quality=result.quality;
    if (keys.length<3 || !options.joint) return;
    var baseline=keys.map(function(k){return k.slice();});
    for (var pass=0;pass<4;pass++) {
        var next=keys.slice();
        for (var i=1;i<keys.length-1;i++) {
            if (quality[i].cut || quality[i+1].cut || quality[i].model==="original") continue;
            var left=keys[i-1], right=keys[i+1], current=keys[i];
            var dt=current[0]-left[0], span=right[0]-left[0];
            if (!(dt>0 && span>dt)) continue;
            var ids=result.automaticIds[i], sample=samples[i];
            // Compare the actual fit against the cost of an abrupt change.
            // All candidates in a pass see the same two neighbours.
            var predictedKey=current.slice();
            for (var axis=1;axis<=5;axis++) {
                if (ids.indexOf(axis)>=0) predictedKey[axis]=left[axis]+(right[axis]-left[axis])*dt/span;
            }
            var cost=function(k){
                var drift=0;
                for (var n=0;n<sample.points.length;n++) {
                    var p=sample.points[n];
                    drift+=Math.abs(VerticalError(p,k,width)-VerticalError(p,predictedKey,width));
                }
                return MeanError(sample.points,k,width)+0.35*GoalWeights(options)[0]*drift/sample.points.length;
            };
            var bestCost=cost(current);
            for (var strength=0.5;strength>=0.03125;strength/=2) {
                var candidate=current.slice();
                for (var axis=1;axis<=5;axis++) {
                    if (ids.indexOf(axis)<0) continue;
                    candidate[axis]+=strength*(predictedKey[axis]-current[axis]);
                }
                var candidateCost=cost(candidate);
                if (candidateCost<bestCost && SafeSmoothing(sample.points,baseline[i],candidate,width) &&
                    SafeSmoothing(sample.validation,baseline[i],candidate,width)) {
                    next[i]=candidate;
                    bestCost=candidateCost;
                }
            }
        }
        keys=next;
    }
    var start=0;
    for (var end=1;end<=keys.length;end++) {
        if (end<keys.length && !quality[end].cut) continue;
        EvolveShot(result,samples,width,options,baseline,keys,start,end);
        start=end;
    }
    keys=result.keys;
    for (var i=0;i<keys.length;i++) {
        var key=keys[i], q=quality[i], sample=samples[i];
        var prior=i && !q.cut ? quality[i-1].depth : null;
        q.depth=DepthAt(sample.points,key,width,options,result.automaticIds[i].indexOf(6)>=0,
            prior,prior ? key[0]-keys[i-1][0] : 0,sample.focus);
        var stats=HeightStats(sample.points,key,width);
        q.afterPx=stats.mean;
        q.medianPx=stats.median;
        q.p95Px=stats.p95;
        var checked=HeightStats(sample.validation,key,width);
        q.validation.after=checked && checked.mean;
        q.validation.p95=checked && checked.p95;
        for (var j=0;j<sample.points.length;j++)
            q.references[j][4]=VerticalError(sample.points[j],key,width);
    }
    result.keys=keys;
}

function StartStereoAnalysis(interval, selection, replaceExisting, options, localMatch, cache, singleFrame) {
    var target = AlignmentTarget(), comp = target.comp, right = target.layer;
    var stereo = right.containingComp, left = stereo.layer("Left");
    if (!left || left.width !== right.width || left.height !== right.height)
        throw new Error("Gleich große Augen benötigt. Linke Ebene Left nennen.");
    var fps = 1 / comp.frameDuration;
    var start = comp.workAreaStart, duration = comp.workAreaDuration;
    var first = Math.round(Math.max(start, left.inPoint, right.inPoint) * fps);
    var end = Math.round(Math.min(start + duration, left.outPoint, right.outPoint) * fps);
    if (singleFrame) {
        first = Math.round(comp.time * fps);
        end = first + 1;
        if (first < Math.round(Math.max(left.inPoint,right.inPoint,0)*fps) ||
            end > Math.round(Math.min(left.outPoint,right.outPoint,comp.duration)*fps))
            throw new Error("No overlapping stereo frame at playhead.");
        options.adaptive = false;
    }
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
    var timelineSamples=[];
    function checkInterpolation() {
        result.interpolationChecks=[];
        for (var i=result.keys.length-2;i>0;i--) {
            var key=result.keys[i], frame=Math.round((key[0]+right.startTime)*fps);
            if (!probes[frame] || result.quality[i].cut || result.quality[i+1].cut) continue;
            var prev=result.keys[i-1], next=result.keys[i+1], predicted=key.slice();
            var fraction=(key[0]-prev[0])/(next[0]-prev[0]);
            for (var j=1;j<=5;j++) predicted[j]=prev[j]+fraction*(next[j]-prev[j]);
            var quality=result.quality[i];
            var points=quality.references.map(function(r){return {x:r[2],y:r[3],target:r[1]};});
            var interpolated=HeightStats(points,predicted,right.width);
            var measured=HeightStats(points,key,right.width);
            var keep=(interpolated.mean>options.tolerance && interpolated.mean>measured.mean+0.1) ||
                (interpolated.p95>options.tolerance && interpolated.p95>measured.p95+0.25);
            if (Math.abs(key[6]-prev[6]-fraction*(next[6]-prev[6]))>0.25) keep=true;
            result.interpolationChecks.push({frame:frame,error:interpolated.mean,p95:interpolated.p95,kept:keep});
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

    var useWasm=options.wasm!==false,retryWasm=false,wasmScale=1;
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
                fit=AnalyzeWasm(left,right,time,initial,editable,options.fine,wasmScale);
                validation=fit.validation;
                coarsePairs=fit.coarsePairs;
            } catch (error) {
                if (error.retryNextFrame && wasmScale===1 && right.width>=1280 &&
                    right.width%2===0 && right.height%2===0) {
                    wasmScale=0.5;
                    return;
                }
                useWasm=false;
                retryWasm=!!error.retryNextFrame;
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
        var model=options.validateGeometry ? ValidateGeometry(fit,initial,editable,validation,right.width) : "projective";
        var smoothing=0;
        if (last>=0 && elapsed>0 && options.geometrySmooth>0 && model!=="original") {
            var unsmoothed=fit.key, upper=Math.exp(-elapsed/options.geometrySmooth);
            // Refine the safe blend instead of dropping abruptly to half strength.
            for (var attempt=0;attempt<8 && upper-smoothing>0.001;attempt++) {
                var weight=attempt===0 ? upper : (upper+smoothing)/2;
                var candidate=unsmoothed.slice();
                for (var g=1;g<=5;g++) {
                    if (editable.indexOf(g)<0) continue;
                    candidate[g]=unsmoothed[g]+weight*(result.keys[last][g]-unsmoothed[g]);
                }
                if (SafeSmoothing(fit.good,unsmoothed,candidate,right.width) &&
                    SafeSmoothing(validation,unsmoothed,candidate,right.width)) {
                    fit.key=candidate;
                    smoothing=weight;
                } else {
                    upper=weight;
                }
            }
        }
        if (model!=="original") {
            RefineStereoBalance(fit,validation,editable,right.width,right.height,options,
                last<0 ? null : result.keys[last],last<0 ? null : result.quality[last].depth,elapsed,focus);
        }
        var stats=HeightStats(fit.good,fit.key,right.width);
        var checked=HeightStats(validation,fit.key,right.width);
        fit.afterPx=stats.mean;
        fit.medianPx=stats.median;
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
        if (options.joint) timelineSamples.push({points:fit.good,validation:validation,focus:focus});
        result.keys.push(fit.key);
        result.automaticIds.push(editable);
        result.quality.push({engine:useWasm ? (fit.scale===0.5 ? "WASM 50%" : "WASM") : "JSX",depth:depth,pairs:fit.pairs, medianPx:fit.medianPx, generations:fit.generations,
            beforePx:fit.beforePx, seedPx:fit.seedPx, afterPx:fit.afterPx,coarsePairs:coarsePairs,
            model:model,smoothing:smoothing,p95Px:stats.p95,
            validation:{count:validation.length,before:MeanError(validation,initial,right.width),
                after:checked && checked.mean,p95:checked && checked.p95},
            cut:!!cuts[Math.round(time*fps)], references:fit.good.map(function(p) {
                return [p.leftX,p.target,p.x,p.y,VerticalError(p,fit.key,right.width)];
            })});
        if (retryWasm) { useWasm=true; retryWasm=false; }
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
            BalanceTimeline(result,timelineSamples,right.width,options);
            if (options.adaptive) checkInterpolation();
            TrackEdgeRegions(result.quality);
            var previous=ProjectAnalysis(right);
            // Retain edited pairs even when a partial analysis uses other times.
            result.editedFrames=previous && previous.editedFrames || [];
            if (previous && previous.quality) {
                for (var i=0;i<previous.keys.length;i++) {
                    var old=previous.quality[i];
                    if (!old || !old.manualReferences) continue;
                    var timeKey=previous.keys[i][0];
                    result.editedFrames=result.editedFrames.filter(function(frame){
                        return Math.abs(frame.time-timeKey)>0.0001/result.fps;
                    });
                    result.editedFrames.push({time:timeKey,quality:old});
                }
            }
            var hasEditable=result.automaticIds.some(function(ids){return ids.length>0;});
            RememberAutomaticValues(result,previous,replaceExisting);
            if (singleFrame || (selection==="6" && replaceExisting && !localMatch)) {
                var count = ApplyAlignment(result,"source",0,0,selection,singleFrame?"single":"replace",false,false,options.protectManual);
                var saved = previous || result;
                if (previous) {
                    var index=0, epsilon=0.0001/fps;
                    if (!saved.quality) saved.quality=saved.keys.map(function(){return null;});
                    for (var n=0;n<result.keys.length;n++) {
                        var key=result.keys[n];
                        while (index<saved.keys.length && saved.keys[index][0]<key[0]-epsilon) index++;
                        if (index<saved.keys.length && Math.abs(saved.keys[index][0]-key[0])<epsilon) {
                            selection.split(",").forEach(function(id){saved.keys[index][id]=key[id];});
                            saved.quality[index]=result.quality[n];
                        } else {
                            saved.keys.splice(index,0,key);
                            saved.quality.splice(index,0,result.quality[n]);
                        }
                    }
                    saved.automaticCurves=result.automaticCurves;
                    saved.editedFrames=result.editedFrames;
                    if (!singleFrame) {
                        saved.depthOptions=result.depthOptions;
                        if (saved.selection && (","+saved.selection+",").indexOf(",6,")<0) saved.selection+=",6";
                        for (var m=0;m<saved.keys.length;m++) {
                            var time=saved.keys[m][0];
                            if (time>=result.region[0]-epsilon && time<result.region[1]-epsilon)
                                saved.keys[m][6]=current.property(6).valueAtTime(time+right.startTime,true);
                        }
                    }
                    if (saved.region) saved.region=[Math.min(saved.region[0],result.region[0]),Math.max(saved.region[1],result.region[1])];
                }
                ProjectAnalysis(right,saved);
                return {done:true,result:result,count:count,single:singleFrame};
            }
            return {done:true, result:result, count:ApplyAlignment(result,"work",0,0,selection,
                replaceExisting ? "replace" : "keep",hasEditable || !previous,localMatch,options.protectManual)};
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
        "Allow scripts to write files for export<context=\"ECS3D panel\"/>": ["Allow scripts to write files for export","Für den Export Schreibzugriff erlauben","Permita escribir archivos para exportar","Autorisez l’écriture des fichiers pour exporter","書き出しにはファイル書き込みを許可してください","내보내려면 파일 쓰기를 허용하세요","Разрешите запись файлов для экспорта","导出前请允许脚本写入文件"],
        "Interval (s)<context=\"ECS3D panel\"/>": ["Interval (s)","Intervall (Sekunden)","Intervalo (s)","Intervalle (s)","間隔 (秒)","간격 (초)","Интервал (с)","间隔（秒）"],
        "Adaptive analysis<context=\"ECS3D panel\"/>": ["Adaptive analysis","Adaptive Analyse","Análisis adaptativo","Analyse adaptative","適応解析","적응형 분석","Адаптивный анализ","自适应分析"],
        "Unambiguous L/R pairs. Add other pairs manually.<context=\"ECS3D panel\"/>": ["Unambiguous L/R pairs. Add other pairs manually.","Eindeutige L/R-Paare. Weitere Paare manuell hinzufügen.","Pares I/D identificados. Añada los demás a mano.","Paires G/D identifiées. Ajoutez les autres manuellement.","左右ペアを検出。他は手動で追加してください。","좌우 쌍을 찾았습니다. 나머지는 직접 추가하세요.","Найденные пары. Остальные добавьте вручную.","已识别左右配对。请手动添加其他配对。"],
        "Check output folder<context=\"ECS3D panel\"/>": ["Check output folder","Ausgabeordner prüfen","Compruebe la carpeta de salida","Vérifiez le dossier de sortie","出力先を確認","출력 폴더 확인","Проверьте папку вывода","检查输出目录"],
        "Already exists<context=\"ECS3D panel\"/>": ["Already exists","Bereits vorhanden","Ya existe","Existe déjà","既に存在します","이미 존재함","Уже существует","已存在"],
        "Clear the render queue first.<context=\"ECS3D panel\"/>": ["Clear the render queue first.","Renderliste zuerst leeren.","Vacíe la cola de renderizado.","Videz la file de rendu.","レンダーキューを空にしてください。","렌더 대기열을 비우세요.","Очистите очередь рендера.","请先清空渲染队列。"],
        "Copy entire project after each pair (.ecproj)<context=\"ECS3D panel\"/>": ["Copy entire project after each pair (.ecproj)","Kopie des gesamten Projekts nach jedem Paar (.ecproj)","Copiar todo el proyecto tras cada par (.ecproj)","Copier le projet entier après chaque paire (.ecproj)","各ペアの後でプロジェクト全体をコピー (.ecproj)","쌍마다 전체 프로젝트 복사 (.ecproj)","Копия всего проекта после каждой пары (.ecproj)","每对完成后复制整个项目 (.ecproj)"],
        "Output folder<context=\"ECS3D panel\"/>": ["Output folder","Zielordner","Carpeta de salida","Dossier de sortie","出力先","출력 폴더","Папка вывода","输出目录"],
        "Remove<context=\"ECS3D panel\"/>": ["Remove","Entfernen","Quitar","Retirer","削除","제거","Убрать","移除"],
        "Scan folder<context=\"ECS3D panel\"/>": ["Scan folder","Ordner durchsuchen","Explorar carpeta","Analyser le dossier","フォルダー検索","폴더 검색","Поиск в папке","扫描文件夹"],
        "Batch processing…<context=\"ECS3D panel\"/>": ["Batch processing…","Stapelverarbeitung …","Procesamiento por lotes…","Traitement par lots…","一括処理…","일괄 처리…","Пакетная обработка…","批量处理…"],
        "Shift convergence curve in selected range<context=\"ECS3D panel\"/>": ["Shift convergence curve in selected range","Konvergenzkurve im gewählten Bereich verschieben","Desplazar la curva de convergencia en el intervalo seleccionado","Décaler la courbe de convergence sur la plage choisie","選択範囲の輻輳曲線を移動","선택 구간의 수렴 곡선 이동","Сдвинуть кривую конвергенции в выбранном диапазоне","平移所选范围内的会聚曲线"],
        "Auto setup…<context=\"ECS3D panel\"/>": ["Auto setup…","Automatisch bearbeiten …","Procesamiento automático…","Traitement automatique…","自動処理…","자동 처리…","Автообработка…","自动处理…"],
        "New composition from both full clips<context=\"ECS3D panel\"/>": ["New composition from both full clips","Neue Komposition aus beiden vollständigen Videos","Nueva composición con ambos vídeos completos","Nouvelle composition avec les deux vidéos entières","両方の全クリップから新規コンポジションを作成","두 전체 영상으로 새 컴포지션 생성","Новая композиция из двух полных видео","使用两个完整视频新建合成"],
        "Synchronize automatically<context=\"ECS3D panel\"/>": ["Synchronize automatically","Automatisch synchronisieren","Sincronizar automáticamente","Synchroniser automatiquement","自動同期","자동 동기화","Автосинхронизация","自动同步"],
        "Match colors<context=\"ECS3D panel\"/>": ["Match colors","Farben angleichen","Igualar colores","Harmoniser les couleurs","色合わせ","색상 맞추기","Согласовать цвета","匹配颜色"],
        "Correct wide-angle distortion<context=\"ECS3D panel\"/>": ["Correct wide-angle distortion","Weitwinkel entzerren","Corregir gran angular","Corriger le grand-angle","広角歪みを補正","광각 왜곡 보정","Исправить искажение объектива","校正广角畸变"],
        "Fit both views<context=\"ECS3D panel\"/>": ["Fit both views","Beide Bilder einpassen","Ajustar ambas vistas","Ajuster les deux vues","両画像を調整","두 영상 맞추기","Вписать оба изображения","适配双眼画面"],
        "Start<context=\"ECS3D panel\"/>": ["Start","Starten","Iniciar","Démarrer","開始","시작","Начать","开始"],
        "Select both videos.<context=\"ECS3D panel\"/>": ["Select both videos.","Beide Videos auswählen.","Seleccione ambos vídeos.","Sélectionnez les deux vidéos.","両方の動画を選択してください。","두 영상을 선택하세요.","Выберите оба видео.","请选择两个视频。"],
        "Enter lens strength above zero.<context=\"ECS3D panel\"/>": ["Enter lens strength above zero.","Entzerrung größer als 0 einstellen.","Indique una corrección positiva.","Choisissez une correction positive.","正の補正値を指定してください。","양수 보정값을 입력하세요.","Укажите положительную коррекцию.","请输入正校正值。"],
        "Automatic geometry and convergence<context=\"ECS3D panel\"/>": ["Automatic geometry and convergence","Automatische Geometrie und Konvergenz","Geometría y convergencia automáticas","Géométrie et convergence automatiques","自動幾何補正と輻輳調整","자동 기하 및 수렴 조정","Автогеометрия и конвергенция","自动几何与会聚调整"],
        "Check cancelled<context=\"ECS3D panel\"/>": ["Check cancelled","Prüfung abgebrochen","Comprobación cancelada","Vérification annulée","チェックを中止しました","검사 취소됨","Проверка отменена","检查已取消"],
        "Automatically check after range analysis<context=\"ECS3D panel\"/>": ["Automatically check after range analysis","Nach Bereichsanalyse automatisch prüfen","Comprobar tras analizar el intervalo","Vérifier après analyse de la plage","範囲解析後に自動チェック","구간 분석 후 자동 검사","Проверять после анализа диапазона","范围分析后自动检查"],
        "Protect manual keyframes when replacing<context=\"ECS3D panel\"/>": ["Protect manual keyframes when replacing","Manuelle Keyframes beim Ersetzen schützen","Proteger fotogramas clave manuales al reemplazar","Protéger les images clés manuelles lors du remplacement","置換時に手動キーフレームを保護","교체 시 수동 키프레임 보호","Сохранять ручные ключи при замене","替换时保护手动关键帧"],
        "Measure output vertical error at playhead<context=\"ECS3D panel\"/>": ["Measure output vertical error at playhead","Höhenfehler der Ausgabe am Abspielkopf messen","Medir error vertical de salida en el cabezal","Mesurer l’écart vertical de sortie à la tête de lecture","再生位置で出力の垂直誤差を測定","재생 위치에서 출력 수직 오차 측정","Измерить вертикальную ошибку на текущем кадре","测量播放头处输出的垂直误差"],
        "Dynamic crop<context=\"ECS3D panel\"/>": ["Dynamic crop","Dynamischer Bildbeschnitt","Recorte dinámico","Recadrage dynamique","動的クロップ","동적 자르기","Динамическое кадрирование","动态裁剪"],
        "Track and stabilize both eyes<context=\"ECS3D panel\"/>": ["Track and stabilize both eyes","Bewegung analysieren und beide Augen stabilisieren","Seguir movimiento y estabilizar ambos ojos","Suivre et stabiliser les deux vues","動きを追跡し左右を安定化","추적 및 양쪽 안정화","Отследить движение и стабилизировать стереопару","跟踪并稳定双眼"],
        "Apply strength<context=\"ECS3D panel\"/>": ["Apply strength","Stärke anwenden","Aplicar intensidad","Appliquer l’intensité","強度を適用","강도 적용","Применить силу","应用强度"],
        "Stabilization (%)<context=\"ECS3D panel\"/>": ["Stabilization (%)","Stabilisierung (%)","Estabilización (%)","Stabilisation (%)","安定化 (%)","안정화 (%)","Стабилизация (%)","防抖 (%)"],
        "Suggest two tracking points<context=\"ECS3D panel\"/>": ["Suggest two tracking points","Zwei Trackingpunkte vorschlagen","Sugerir dos puntos de seguimiento","Proposer deux points de suivi","追跡点を2つ提案","추적점 두 개 제안","Предложить две точки трекинга","推荐两个跟踪点"],
        "Load profile<context=\"ECS3D panel\"/>": ["Load profile","Profil laden","Cargar perfil","Charger le profil","プロファイルを読み込む","프로필 불러오기","Загрузить профиль","加载配置"],
        "Save profile<context=\"ECS3D panel\"/>": ["Save profile","Profil speichern","Guardar perfil","Enregistrer le profil","プロファイルを保存","프로필 저장","Сохранить профиль","保存配置"],
        "Profile<context=\"ECS3D panel\"/>": ["Profile","Profil","Perfil","Profil","プロファイル","프로필","Профиль","配置"],
        "Right (%) · blank = left<context=\"ECS3D panel\"/>": ["Right (%) · blank = left","Rechts (%) · leer = links","Derecha (%) · vacío = izquierda","Droite (%) · vide = gauche","右 (%) · 空欄は左と同じ","오른쪽 (%) · 비우면 왼쪽과 동일","Справа (%) · пусто = как слева","右眼 (%) · 留空同左眼"],
        "Check sync at start, middle and end<context=\"ECS3D panel\"/>": ["Check sync at start, middle and end","Zeitversatz am Anfang, in der Mitte und am Ende prüfen","Comprobar sincronización al inicio, en medio y al final","Vérifier la synchro au début, au milieu et à la fin","開始・中間・終了時の同期を確認","시작, 중간, 끝 동기화 확인","Проверить синхронизацию в начале, середине и конце","检查开头、中间和结尾的同步"],
        "Apply offset in range<context=\"ECS3D panel\"/>": ["Apply offset in range","Bereich verschieben","Aplicar desplazamiento al intervalo","Décaler sur la plage","範囲にオフセットを適用","구간 오프셋 적용","Сместить в диапазоне","应用范围偏移"],
        "Restore automatic convergence in range<context=\"ECS3D panel\"/>": ["Restore automatic convergence in range","Automatische Konvergenz im Bereich wiederherstellen","Restaurar convergencia automática en el intervalo","Rétablir la convergence automatique sur la plage","範囲内の自動輻輳を復元","구간 자동 수렴 복원","Восстановить автосведение в диапазоне","恢复范围内的自动会聚"],
        "Auto convergence – Work area<context=\"ECS3D panel\"/>": ["Auto convergence – Work area","Konvergenz im Arbeitsbereich neu berechnen","Convergencia automática en el área de trabajo","Convergence automatique sur la zone de travail","作業範囲の輻輳を自動計算","작업 영역 자동 수렴","Автосведение в рабочей области","工作区自动会聚"],
        "Alt-drag to offset the curve in range. Ctrl+Alt for fine adjustment.<context=\"ECS3D panel\"/>": ["Alt-drag to offset the curve in range. Ctrl+Alt for fine adjustment.","Alt ziehen: Kurve im Bereich verschieben. Strg+Alt für Feinjustage.","Alt y arrastrar para desplazar la curva en el intervalo. Ctrl+Alt para ajuste fino.","Alt + glisser pour décaler la courbe sur la plage. Ctrl+Alt pour affiner.","Alt＋ドラッグで範囲内の曲線を移動。Ctrl＋Altで微調整。","Alt 드래그로 구간 곡선 이동. Ctrl+Alt로 미세 조정.","Alt и перетаскивание смещают кривую в диапазоне. Ctrl+Alt для точной настройки.","按住 Alt 拖动以偏移范围内的曲线。Ctrl+Alt 微调。"],
        "Restore saved convergence at the playhead. Values between measurements are interpolated.<context=\"ECS3D panel\"/>": ["Restore saved convergence at the playhead. Values between measurements are interpolated.","Gespeicherte Konvergenz am Abspielkopf wiederherstellen. Zwischen Messpunkten wird interpoliert.","Restaurar la convergencia en el cabezal e interpolar entre mediciones.","Rétablir la convergence à la tête de lecture par interpolation entre les mesures.","再生位置の輻輳を復元します。測定点間は補間されます。","재생 위치의 수렴을 복원합니다. 측정점 사이는 보간합니다.","Восстановить сведение на текущем кадре с интерполяцией между измерениями.","恢复播放头处的会聚值，测量点之间采用插值。"],
        "Restore automatic convergence<context=\"ECS3D panel\"/>": ["Restore automatic convergence","Automatische Konvergenz wiederherstellen","Restaurar convergencia automática","Rétablir la convergence automatique","自動輻輳を復元","자동 수렴 복원","Восстановить автоматическое сведение","恢复自动会聚"],
        "Hold Ctrl while dragging for fine adjustment<context=\"ECS3D panel\"/>": ["Hold Ctrl while dragging for fine adjustment","Strg beim Ziehen für Feinjustage halten","Mantén Ctrl al arrastrar para ajustar con precisión","Maintenez Ctrl en faisant glisser pour un réglage fin","Ctrl を押しながらドラッグして微調整","Ctrl을 누른 채 드래그하면 미세 조정됩니다","Удерживайте Ctrl при перетаскивании для точной настройки","拖动时按住 Ctrl 进行微调"],
        "Fine adjustment (Ctrl)<context=\"ECS3D panel\"/>": ["Fine adjustment (Ctrl)","Feinjustage (Strg)","Ajuste fino (Ctrl)","Réglage fin (Ctrl)","微調整 (Ctrl)","미세 조정 (Ctrl)","Точная настройка (Ctrl)","微调 (Ctrl)"],
        "Rectify and reanalyze<context=\"ECS3D panel\"/>": ["Rectify and reanalyze","Entzerren und neu analysieren","Rectificar y volver a analizar","Corriger et réanalyser","歪みを補正して再解析","왜곡 보정 후 재분석","Исправить дисторсию и повторить анализ","校正并重新分析"],
        "Select two points in Tracker, analyze and apply.<context=\"ECS3D panel\"/>": ["Select two points in Tracker, analyze and apply.","Im Tracker zwei Punkte wählen, analysieren und anwenden.","Selecciona dos puntos, analiza y aplica el seguimiento.","Choisissez deux points dans le suivi, analysez et appliquez.","トラッカーで2点を選び、解析して適用します。","트래커에서 두 점을 선택하고 분석 후 적용하세요.","Выберите две точки в трекере, выполните анализ и примените.","在跟踪器中选择两点，分析并应用。"],
        "Auto-fit both eyes after tracking<context=\"ECS3D panel\"/>": ["Auto-fit both eyes after tracking","Nach Tracking gemeinsam einpassen","Ajustar ambas vistas tras el seguimiento","Ajuster les deux vues après suivi","追跡後に左右を自動調整","추적 후 양쪽 자동 맞춤","Подогнать обе стороны после трекинга","跟踪后自动适配双眼"],
        "Prepare stereo output<context=\"ECS3D panel\"/>": ["Prepare stereo output","Stereo-Ausgabe vorbereiten","Preparar salida estéreo","Préparer la sortie stéréo","ステレオ出力を準備","스테레오 출력 준비","Подготовить стереовывод","准备立体输出"],
        "Shared zoom (%)<context=\"ECS3D panel\"/>": ["Shared zoom (%)","Gemeinsamer Zoom (%)","Zoom común (%)","Zoom commun (%)","共通ズーム (%)","공통 확대 (%)","Общий масштаб (%)","共同缩放 (%)"],
        "Wide-angle correction (%)<context=\"ECS3D panel\"/>": ["Wide-angle correction (%)","Weitwinkel (%)","Corrección angular (%)","Correction grand-angle (%)","広角補正 (%)","광각 보정 (%)","Коррекция широкого угла (%)","广角校正 (%)"],
        "Stabilize both eyes together<context=\"ECS3D panel\"/>": ["Stabilize both eyes together","Beide Augen gemeinsam stabilisieren","Estabilizar ambos ojos juntos","Stabiliser les deux vues ensemble","左右を同時に安定化","양쪽 영상 함께 안정화","Общая стабилизация стереопары","双眼同步防抖"],
        "Camera<context=\"ECS3D panel\"/>": ["Camera","Kamera","Cámara","Caméra","カメラ","카메라","Камера","相机"],
        "Auto-align geometry and set keyframe here<context=\"ECS3D panel\"/>": ["Auto-align geometry and set keyframe here","Geometrie am Abspielkopf automatisch justieren","Ajustar geometría y crear fotograma clave aquí","Aligner la géométrie et créer une image clé ici","現在位置で自動整列してキーフレームを設定","현재 위치에서 자동 정렬 및 키프레임 설정","Выровнять геометрию и задать ключ здесь","自动对齐并在当前位置设置关键帧"],
        "No reliable audio match<context=\"ECS3D panel\"/>": ["No reliable audio match","Keine eindeutige Tonspur","Sin coincidencia de audio fiable","Aucune correspondance audio fiable","音声の一致を確認できません","오디오 일치 불확실","Нет надёжного совпадения звука","音频匹配不可靠"],
        "Eye order inconclusive<context=\"ECS3D panel\"/>": ["Eye order inconclusive","Augenfolge unklar","Orden incierto","Ordre indéterminé","左右を判定できません","좌우 순서 불명","Порядок неясен","无法确定左右顺序"],
        "Eyes likely swapped<context=\"ECS3D panel\"/>": ["Eyes likely swapped","Vermutlich vertauscht","Ojos probablemente invertidos","Yeux probablement inversés","左右が逆の可能性があります","좌우가 바뀐 것으로 보입니다","Ракурсы, вероятно, перепутаны","左右可能颠倒"],
        "Eye order likely correct<context=\"ECS3D panel\"/>": ["Eye order likely correct","Vermutlich richtig","Orden probablemente correcto","Ordre probablement correct","左右の順序は正しいと思われます","좌우 순서가 맞는 것으로 보입니다","Порядок, вероятно, верный","左右顺序可能正确"],
        "Create copy with eyes swapped<context=\"ECS3D panel\"/>": ["Create copy with eyes swapped","Kopie mit vertauschten Augen erstellen","Crear copia intercambiando los ojos","Créer une copie en inversant les yeux","左右を入れ替えたコピーを作成","좌우를 바꾼 복사본 만들기","Создать копию с переставленными ракурсами","创建左右互换的副本"],
        "Estimate eye order<context=\"ECS3D panel\"/>": ["Estimate eye order","Augenfolge abschätzen","Estimar el orden de los ojos","Estimer l’ordre des yeux","左右の順序を推定","좌우 순서 추정","Определить порядок ракурсов","估计左右顺序"],
        "Compare audio only<context=\"ECS3D panel\"/>": ["Compare audio only","Nur Tonspuren vergleichen","Comparar solo audio","Comparer uniquement le son","音声のみ比較","오디오만 비교","Сравнить только звук","仅比较音频"],
        "Adjust ECS3D Lens separately on Left and Right, then analyse again. Leave corrected footage at zero FOV.<context=\"ECS3D panel\"/>": ["Adjust ECS3D Lens separately on Left and Right, then analyse again. Leave corrected footage at zero FOV.","ECS3D Lens auf Left und Right getrennt einstellen und neu analysieren. Bei bereits entzerrtem Material den Bildwinkel auf 0 lassen.","Ajusta ECS3D Lens en Left y Right y repite el análisis. Para material corregido, deja el campo de visión en 0.","Réglez ECS3D Lens sur Left et Right puis relancez l’analyse. Pour les images déjà corrigées, laissez le champ de vision à 0.","Left と Right の ECS3D Lens を個別に設定し、再解析します。補正済み映像の画角は 0 のままにします。","Left와 Right의 ECS3D Lens를 각각 설정하고 다시 분석하세요. 보정된 영상은 화각을 0으로 유지하세요.","Настройте ECS3D Lens отдельно для Left и Right и повторите анализ. Для исправленного материала оставьте угол обзора 0.","分别设置 Left 和 Right 的 ECS3D Lens，然后重新分析。已校正的素材请保持视场角为 0。"],
        "Validation at analysis time<context=\"ECS3D panel\"/>": ["Validation at analysis time","Kontrolle bei Analyse","Control durante el análisis","Contrôle lors de l’analyse","解析時の検証","분석 시 검증","Контроль при анализе","分析时验证"],
        "No measurements above tolerance<context=\"ECS3D panel\"/>": ["No measurements above tolerance","Keine auffälligen Messpunkte","No hay mediciones fuera de tolerancia","Aucune mesure hors tolérance","許容値を超えた測定点はありません","허용치를 초과한 측정점이 없습니다","Нет точек за пределами допуска","没有超出容差的测量点"],
        "Next measurement above tolerance<context=\"ECS3D panel\"/>": ["Next measurement above tolerance","Nächsten auffälligen Messpunkt anzeigen","Siguiente medición fuera de tolerancia","Mesure suivante hors tolérance","許容値を超えた次の測定点","허용치를 초과한 다음 측정점","Следующая точка за пределами допуска","下一个超出容差的测量点"],
        "Remove automatic pairs inside a dragged rectangle<context=\"ECS3D panel\"/>": ["Remove automatic pairs inside a dragged rectangle","Automatische Paare im Rechteck entfernen","Eliminar pares automáticos dentro del rectángulo","Retirer les paires automatiques du rectangle","矩形内の自動ペアを削除","사각형 안의 자동 쌍 삭제","Удалить автоматические пары в прямоугольнике","移除矩形内的自动点对"],
        "Add pair<context=\"ECS3D panel\"/>": ["Add pair","Paar hinzufügen","Añadir par","Ajouter une paire","ペアを追加","쌍 추가","Добавить пару","添加点对"],
        "Delete pair<context=\"ECS3D panel\"/>": ["Delete pair","Paar löschen","Eliminar par","Supprimer la paire","ペアを削除","쌍 삭제","Удалить пару","删除点对"],
        "Keep at least ten pairs<context=\"ECS3D panel\"/>": ["Keep at least ten pairs","Mindestens zehn Paare behalten","Conservar al menos diez pares","Conserver au moins dix paires","10 組以上残してください","최소 10쌍 유지","Оставьте минимум десять пар","至少保留十对"],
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
        "Compare motion and available audio<context=\"ECS3D panel\"/>": ["Compare motion and available audio","Bewegung und vorhandenen Ton vergleichen","Comparar movimiento y audio disponible","Comparer le mouvement et le son disponible","動きと利用可能な音声を比較","움직임과 사용 가능한 오디오 비교","Сравнить движение и доступный звук","比较运动和可用音频"],
        "Create synced copy from sources<context=\"ECS3D panel\"/>": ["Create synced copy from sources","Synchronisierte Kopie aus Quellen erstellen","Crear copia sincronizada de las fuentes","Créer une copie synchronisée des sources","素材から同期コピーを作成","원본에서 동기화 사본 만들기","Создать синхронную копию исходников","从源视频创建同步副本"],
        "Match video size, pixel aspect and frame rate<context=\"ECS3D panel\"/>": ["Match video size, pixel aspect and frame rate","Passende Videoformate erforderlich","Iguala tamaño, aspecto de píxel y frecuencia","Vérifier taille, pixels et cadence","サイズ、ピクセル比、フレームレートを揃えてください","크기, 픽셀 비율, 프레임률을 맞추세요","Проверьте размер, формат пикселя и частоту кадров","请匹配尺寸、像素比例和帧率"],
        "Check frame range<context=\"ECS3D panel\"/>": ["Check frame range","Framebereich prüfen","Revisa el intervalo","Vérifier la plage","範囲を確認してください","범위를 확인하세요","Проверьте диапазон кадров","检查帧范围"],
        "Ambiguous motion. Try another moment.<context=\"ECS3D panel\"/>": ["Ambiguous motion. Try another moment.","Keine eindeutige Bewegung","Movimiento ambiguo. Prueba otro instante.","Mouvement ambigu. Essayer un autre instant.","動きが不明確です。別の時点を選択してください。","움직임이 불분명합니다. 다른 시점을 선택하세요.","Движение неоднозначно. Выберите другой момент.","运动不明确，请换一个时间点。"],
        "Check<context=\"ECS3D panel\"/>": ["Check","Prüfung","Control","Contrôle","検証","검사","Проверка","检查"],
        "Measure output across selected range<context=\"ECS3D panel\"/>": ["Measure output across selected range","Ausgabe im gewählten Bereich nachmessen","Medir la salida del intervalo seleccionado","Mesurer la sortie sur la plage sélectionnée","選択範囲の出力を測定","선택 구간의 출력 측정","Измерить выход в выбранном диапазоне","测量所选范围的输出"],
        "Input → output · independent matches<context=\"ECS3D panel\"/>": ["Input → output · independent matches","Eingang → Ausgabe · unabhängige Messpunkte","Entrada → salida · puntos independientes","Entrée → sortie · points indépendants","入力 → 出力 · 独立した対応点","입력 → 출력 · 독립 대응점","Вход → выход · независимые пары","输入 → 输出 · 独立匹配点"],
        "Go to highest P95 vertical error<context=\"ECS3D panel\"/>": ["Go to highest P95 vertical error","Zum größten P95-Höhenfehler","Ir al mayor error vertical P95","Aller à l’erreur verticale P95 maximale","垂直誤差 P95 が最大のフレームへ","수직 오차 P95가 가장 큰 프레임으로","К максимальной ошибке P95","跳至垂直误差 P95 最大的帧"],
        "Depth offset (% of width, + farther away)<context=\"ECS3D panel\"/>": ["Depth offset (% of width, + farther away)","Tiefenversatz (% der Breite, + weiter hinten)","Desplazamiento (% del ancho, + más lejos)","Décalage (% de la largeur, + vers le fond)","奥行き調整（幅の%、＋で奥へ）","깊이 이동(너비 %, +는 뒤로)","Сдвиг (% ширины, + дальше)","深度偏移（宽度百分比，正值向后）"],
        "Subframe sync (frame blending)<context=\"ECS3D panel\"/>": ["Subframe sync (frame blending)","Subframe-Synchronisation (Bildmischung)","Sincronización subfotograma (mezcla)","Synchronisation sous-image (fusion)","サブフレーム同期（フレーム合成）","서브프레임 동기화(프레임 혼합)","Субкадровая синхронизация (смешивание)","亚帧同步（帧混合）"],
        "Optimize keyframes together<context=\"ECS3D panel\"/>": ["Optimize keyframes together","Keyframes gemeinsam optimieren","Optimizar fotogramas clave en conjunto","Optimiser ensemble les images clés","複数のキーフレームをまとめて最適化","키프레임 공동 최적화","Совместная оптимизация ключевых кадров","联合优化关键帧"],
        "Update available<context=\"ECS3D panel\"/>": ["Update available","Update verfügbar","Actualización disponible","Mise à jour disponible","更新があります","업데이트 사용 가능","Доступно обновление","有可用更新"],
        "Size (%)<context=\"ECS3D panel\"/>": ["Size (%)","Größe (%)","Tamaño (%)","Taille (%)","サイズ (%)","크기 (%)","Размер (%)","尺寸 (%)"],
        "Speed (%)<context=\"ECS3D panel\"/>": ["Speed (%)","Tempo (%)","Velocidad (%)","Vitesse (%)","速度 (%)","속도 (%)","Скорость (%)","速度 (%)"],
        "Disparity / window risk<context=\"ECS3D panel\"/>": ["Disparity / window risk","Disparität / Fensterrisiko","Disparidad / ventana","Disparité / fenêtre","視差と画枠","시차와 화면 경계","Диспаратность и края кадра","视差与边框"],
        "Red: near · Green: screen · Blue: far\nOrange: near edge risk · Gray: uncertain<context=\"ECS3D panel\"/>": ["Red: near · Green: screen · Blue: far\nOrange: near edge risk · Gray: uncertain","Rot: davor · Grün: Bildebene · Blau: dahinter\nOrange: mögliches Randproblem · Grau: unsicher","Rojo: delante · Verde: pantalla · Azul: detrás\nNaranja: riesgo lateral · Gris: incierto","Rouge : devant · Vert : écran · Bleu : derrière\nOrange : risque au bord · Gris : incertain","赤：手前 · 緑：画面 · 青：奥\nオレンジ：端に注意 · 灰：不明","빨강: 앞 · 초록: 화면 · 파랑: 뒤\n주황: 가장자리 주의 · 회색: 불확실","Красный: ближе · Зелёный: экран · Синий: дальше\nОранжевый: риск у края · Серый: неясно","红：屏前 · 绿：屏幕 · 蓝：屏后\n橙：边缘风险 · 灰：不确定"],
        "Optimization goal<context=\"ECS3D panel\"/>": ["Optimization goal","Optimierungsziel","Objetivo de optimización","Objectif d’optimisation","最適化の目標","최적화 목표","Цель оптимизации","优化目标"],
        "Precision<context=\"ECS3D panel\"/>": ["Precision","Präzision","Precisión","Précision","精度","정밀도","Точность","精度"],
        "Framing<context=\"ECS3D panel\"/>": ["Framing","Bildausschnitt","Encuadre","Cadrage","構図","구도","Кадрирование","构图"],
        "Comfort<context=\"ECS3D panel\"/>": ["Comfort","Komfort","Confort","Confort","快適さ","편안함","Комфорт","舒适度"],
        "Custom weights<context=\"ECS3D panel\"/>": ["Custom weights","Eigene Gewichtung","Pesos personalizados","Pondération personnalisée","重みを指定","사용자 가중치","Свои веса","自定义权重"],
        "Stability<context=\"ECS3D panel\"/>": ["Stability","Bildruhe","Estabilidad","Stabilité","安定性","안정성","Стабильность","稳定性"],
        "Crop<context=\"ECS3D panel\"/>": ["Crop","Beschnitt","Recorte","Recadrage","切り抜き","자르기","Обрезка","裁切"],
        "Depth budget<context=\"ECS3D panel\"/>": ["Depth budget","Tiefenbudget","Presupuesto de profundidad","Budget de profondeur","奥行き範囲","깊이 범위","Диапазон глубины","深度范围"],
        "Frame edge<context=\"ECS3D panel\"/>": ["Frame edge","Bildrand","Borde","Bord","画面端","화면 가장자리","Край кадра","画面边缘"],
        "Shape fidelity<context=\"ECS3D panel\"/>": ["Shape fidelity","Formtreue","Fidelidad de forma","Respect des formes","形状保持","형태 보존","Сохранение формы","形状保真"],
        "Quality report<context=\"ECS3D panel\"/>": ["Quality report","Qualitätsbericht","Informe de calidad","Rapport qualité","品質レポート","품질 보고서","Отчёт о качестве","质量报告"],
        "No analysis<context=\"ECS3D panel\"/>": ["No analysis","Keine Analyse","Sin análisis","Aucune analyse","解析なし","분석 없음","Нет анализа","无分析"],
        "Go to time<context=\"ECS3D panel\"/>": ["Go to time","Zeitpunkt anzeigen","Ir al instante","Aller à cet instant","移動","이동","Перейти","跳转"],
        "Correct clock drift (experimental)<context=\"ECS3D panel\"/>": ["Correct clock drift (experimental)","Kameradrift ausgleichen (experimentell)","Corregir deriva (experimental)","Corriger la dérive (expérimental)","時計のずれを補正（試験）","시간 드리프트 보정 (실험)","Коррекция дрейфа (эксп.)","校正时钟漂移（实验）"],
        "Depth compression / Pop-out (experimental)<context=\"ECS3D panel\"/>": ["Depth compression / Pop-out (experimental)","Tiefenkompression / Pop-out (experimentell)","Compresión de profundidad / Pop-out (experimental)","Compression du relief / Pop-out (expérimental)","奥行き圧縮 / 突き出し（試験）","깊이 압축 / 돌출 (실험)","Сжатие глубины / Pop-out (эксп.)","深度压缩 / 出框（实验）"],
        "Open effect controls<context=\"ECS3D panel\"/>": ["Open effect controls","Effekteinstellungen öffnen","Abrir controles","Ouvrir les réglages","エフェクト設定を開く","효과 설정 열기","Откройте параметры эффекта","打开效果控件"],
        "Estimate lens (experimental)<context=\"ECS3D panel\"/>": ["Estimate lens (experimental)","Objektiv schätzen (experimentell)","Estimar lente (experimental)","Estimer l’objectif (expérimental)","レンズ推定（試験）","렌즈 추정 (실험)","Оценка объектива (эксп.)","估计镜头参数（实验）"],
        "No reliable improvement<context=\"ECS3D panel\"/>": ["No reliable improvement","Keine sichere Verbesserung","Sin mejora fiable","Aucune amélioration fiable","改善を確認できません","확실한 개선 없음","Нет уверенного улучшения","无可靠改善"],
        "Optical center / P1 / P2<context=\"ECS3D panel\"/>": ["Optical center / P1 / P2","Optisches Zentrum / P1 / P2","Centro óptico / P1 / P2","Centre optique / P1 / P2","光学中心 / P1 / P2","광학 중심 / P1 / P2","Оптический центр / P1 / P2","光心 / P1 / P2"],
        "Timing and output<context=\"ECS3D panel\"/>": ["Timing and output","Zeit und Ausgabe","Tiempo y salida","Temps et sortie","時間と出力","시간 및 출력","Время и вывод","时间与输出"],
        "3D monitor<context=\"ECS3D panel\"/>": ["3D monitor","3D-Monitor","Monitor 3D","Moniteur 3D","3Dモニター","3D 모니터","3D-монитор","3D 显示器"],
        "3D monitor off<context=\"ECS3D panel\"/>": ["3D monitor off","3D-Monitor ausgeschaltet","Monitor 3D desactivado","Moniteur 3D désactivé","3Dモニターをオフにしました","3D 모니터 꺼짐","3D-монитор выключен","3D 显示器已关闭"],
        "Full screen on a second display. On Windows use Win+Shift+Arrow. For polarized displays use Full resolution and 1:1 pixel mapping.<context=\"ECS3D panel\"/>": ["Full screen on a second display. On Windows use Win+Shift+Arrow. For polarized displays use Full resolution and 1:1 pixel mapping.","Vollbild auf dem zweiten Bildschirm. Windows: Win+Umschalt+Pfeil. Für Polfilter volle Auflösung und 1:1-Darstellung verwenden.","Pantalla completa en otro monitor. En Windows usa Win+Mayús+Flecha. Para polarización usa resolución completa y píxeles 1:1.","Plein écran sur un second écran. Sous Windows, utilisez Win+Maj+Flèche. En polarisation, choisissez la pleine résolution et un affichage pixel pour pixel.","外部画面に全画面表示します。Windows では Win+Shift+矢印で移動します。偏光式ではフル解像度と等倍表示を使います。","보조 화면 전체 보기. Windows에서는 Win+Shift+화살표로 이동합니다. 편광 방식은 전체 해상도와 1:1 표시를 사용하세요.","Полный экран на втором дисплее. В Windows используйте Win+Shift+стрелку. Для поляризации выберите полное разрешение и масштаб 1:1.","在第二块屏幕上全屏显示。Windows 使用 Win+Shift+方向键移动。偏光屏请使用完整分辨率和 1:1 像素映射。"]
    };
    // END generated i18x
    var language=panel.add("dropdownlist",undefined,["Auto"].concat(locales),{name:"panelLanguage"});
    var installedVersion="0.13.0-beta";
    var updateNotice=null, nextUpdateRead=0;
    function newerVersion(tag) {
        function parts(value) {
            var m=/^v?(\d+)\.(\d+)\.(\d+)(?:-beta(?:\.(\d+))?)?$/.exec(value);
            return m ? [+m[1],+m[2],+m[3],value.indexOf("-beta")<0 ? Infinity : +(m[4] || 0)] : null;
        }
        var current=parts(installedVersion), available=parts(tag);
        if (!available) return false;
        for (var i=0;i<current.length;i++) {
            if (available[i]!==current[i]) return available[i]>current[i];
        }
        return false;
    }
    function refreshUpdateNotice() {
        if (Date.now()<nextUpdateRead) return;
        nextUpdateRead=Date.now()+60000;
        try {
            var helpers=app.run("effect.helpers.list",{}).helpers;
            var folders=[];
            for (var i=0;i<helpers.length;i++) {
                if (helpers[i].name==="ECS3D") folders.push(new File(helpers[i].program).parent.fsName);
            }
            var library=app.run("library.list",{});
            if (library.folder) folders.push(new Folder(library.folder).parent.parent.fsName+"/helpers/ECS3D");
            var latest="";
            for (var j=0;j<folders.length && !latest;j++) {
                var paths=["","arm64/","x86_64/"];
                for (var k=0;k<paths.length;k++) {
                    var file=new File(folders[j]+"/"+paths[k]+"ecs3d-latest.txt");
                    if (!file.exists || !file.open("r")) continue;
                    try {latest=file.read().replace(/^\s+|\s+$/g,"");} finally {file.close();}
                    if (latest) break;
                }
            }
            if (!newerVersion(latest)) return;
            if (!updateNotice) updateNotice=panel.add("edittext",undefined,"",{readonly:true});
            updateNotice.text=_Translate("Update verfügbar")+" "+latest+" · https://github.com/mamekudz/ECS3D/releases";
            panel.layout.layout(true);
        } catch (ignored) {}
    }
    var preference="Auto";
    try {
        if (app.settings.haveSetting("ECS3D","language")) preference=app.settings.getSetting("ECS3D","language");
    } catch (ignored) {}
    language.selection=locales.indexOf(preference)+1;
    // ScriptUI source labels stay stable when translators revise German wording.
    var bindings=[];
    var byGerman={
        "Vollbild auf dem zweiten Bildschirm. Windows: Win+Umschalt+Pfeil. Für Polfilter volle Auflösung und 1:1-Darstellung verwenden.": "Full screen on a second display. On Windows use Win+Shift+Arrow. For polarized displays use Full resolution and 1:1 pixel mapping.<context=\"ECS3D panel\"/>",
        "3D-Monitor ausgeschaltet": "3D monitor off<context=\"ECS3D panel\"/>",
        "3D-Monitor": "3D monitor<context=\"ECS3D panel\"/>",
        "Zeit und Ausgabe":"Timing and output<context=\"ECS3D panel\"/>",
        "Optisches Zentrum / P1 / P2":"Optical center / P1 / P2<context=\"ECS3D panel\"/>",
        "Keine sichere Verbesserung":"No reliable improvement<context=\"ECS3D panel\"/>",
        "Objektiv schätzen (experimentell)":"Estimate lens (experimental)<context=\"ECS3D panel\"/>",
        "Effekteinstellungen öffnen":"Open effect controls<context=\"ECS3D panel\"/>",
        "Tiefenkompression / Pop-out (experimentell)":"Depth compression / Pop-out (experimental)<context=\"ECS3D panel\"/>",
        "Kameradrift ausgleichen (experimentell)":"Correct clock drift (experimental)<context=\"ECS3D panel\"/>",
        "Zeitpunkt anzeigen":"Go to time<context=\"ECS3D panel\"/>",
        "Keine Analyse":"No analysis<context=\"ECS3D panel\"/>",
        "Qualitätsbericht":"Quality report<context=\"ECS3D panel\"/>",
        "Formtreue":"Shape fidelity<context=\"ECS3D panel\"/>",
        "Bildrand":"Frame edge<context=\"ECS3D panel\"/>",
        "Tiefenbudget":"Depth budget<context=\"ECS3D panel\"/>",
        "Beschnitt":"Crop<context=\"ECS3D panel\"/>",
        "Bildruhe":"Stability<context=\"ECS3D panel\"/>",
        "Eigene Gewichtung":"Custom weights<context=\"ECS3D panel\"/>",
        "Komfort":"Comfort<context=\"ECS3D panel\"/>",
        "Bildausschnitt":"Framing<context=\"ECS3D panel\"/>",
        "Präzision":"Precision<context=\"ECS3D panel\"/>",
        "Optimierungsziel":"Optimization goal<context=\"ECS3D panel\"/>",
        "Rot: davor · Grün: Bildebene · Blau: dahinter\nOrange: mögliches Randproblem · Grau: unsicher":"Red: near · Green: screen · Blue: far\nOrange: near edge risk · Gray: uncertain<context=\"ECS3D panel\"/>",
        "Disparität / Fensterrisiko":"Disparity / window risk<context=\"ECS3D panel\"/>",
        "Tempo (%)":"Speed (%)<context=\"ECS3D panel\"/>",
        "Größe (%)":"Size (%)<context=\"ECS3D panel\"/>",
        "Update verfügbar":"Update available<context=\"ECS3D panel\"/>",
        "Keyframes gemeinsam optimieren":"Optimize keyframes together<context=\"ECS3D panel\"/>",
        "Subframe-Synchronisation (Bildmischung)":"Subframe sync (frame blending)<context=\"ECS3D panel\"/>",
        "Tiefenversatz (% der Breite, + weiter hinten)":"Depth offset (% of width, + farther away)<context=\"ECS3D panel\"/>",
        "Für den Export Schreibzugriff erlauben": "Allow scripts to write files for export<context=\"ECS3D panel\"/>",
        "Intervall (s)": "Interval (s)<context=\"ECS3D panel\"/>",
        "Adaptive Analyse": "Adaptive analysis<context=\"ECS3D panel\"/>",
        "Eindeutige L/R-Paare. Weitere Paare manuell hinzufügen.": "Unambiguous L/R pairs. Add other pairs manually.<context=\"ECS3D panel\"/>",
        "Ausgabeordner prüfen": "Check output folder<context=\"ECS3D panel\"/>",
        "Bereits vorhanden": "Already exists<context=\"ECS3D panel\"/>",
        "Renderliste zuerst leeren.": "Clear the render queue first.<context=\"ECS3D panel\"/>",
        "Kopie des gesamten Projekts nach jedem Paar (.ecproj)": "Copy entire project after each pair (.ecproj)<context=\"ECS3D panel\"/>",
        "Zielordner": "Output folder<context=\"ECS3D panel\"/>",
        "Entfernen": "Remove<context=\"ECS3D panel\"/>",
        "Ordner durchsuchen": "Scan folder<context=\"ECS3D panel\"/>",
        "Stapelverarbeitung …": "Batch processing…<context=\"ECS3D panel\"/>",
        "Konvergenzkurve im gewählten Bereich verschieben": "Shift convergence curve in selected range<context=\"ECS3D panel\"/>",
        "Automatische Geometrie und Konvergenz": "Automatic geometry and convergence<context=\"ECS3D panel\"/>",
        "Entzerrung größer als 0 einstellen.": "Enter lens strength above zero.<context=\"ECS3D panel\"/>",
        "Beide Videos auswählen.": "Select both videos.<context=\"ECS3D panel\"/>",
        "Starten": "Start<context=\"ECS3D panel\"/>",
        "Beide Bilder einpassen": "Fit both views<context=\"ECS3D panel\"/>",
        "Weitwinkel entzerren": "Correct wide-angle distortion<context=\"ECS3D panel\"/>",
        "Farben angleichen": "Match colors<context=\"ECS3D panel\"/>",
        "Automatisch synchronisieren": "Synchronize automatically<context=\"ECS3D panel\"/>",
        "Neue Komposition aus beiden vollständigen Videos": "New composition from both full clips<context=\"ECS3D panel\"/>",
        "Automatisch bearbeiten …": "Auto setup…<context=\"ECS3D panel\"/>",
        "Prüfung abgebrochen": "Check cancelled<context=\"ECS3D panel\"/>",
        "Nach Bereichsanalyse automatisch prüfen": "Automatically check after range analysis<context=\"ECS3D panel\"/>",
        "Prüfung": "Check<context=\"ECS3D panel\"/>",
        "Ausgabe im gewählten Bereich nachmessen": "Measure output across selected range<context=\"ECS3D panel\"/>",
        "Eingang → Ausgabe · unabhängige Messpunkte": "Input → output · independent matches<context=\"ECS3D panel\"/>",
        "Zum größten P95-Höhenfehler": "Go to highest P95 vertical error<context=\"ECS3D panel\"/>",
        "Keine eindeutige Tonspur": "No reliable audio match<context=\"ECS3D panel\"/>",
        "Augenfolge unklar": "Eye order inconclusive<context=\"ECS3D panel\"/>",
        "Vermutlich vertauscht": "Eyes likely swapped<context=\"ECS3D panel\"/>",
        "Vermutlich richtig": "Eye order likely correct<context=\"ECS3D panel\"/>",
        "Kopie mit vertauschten Augen erstellen": "Create copy with eyes swapped<context=\"ECS3D panel\"/>",
        "Augenfolge abschätzen": "Estimate eye order<context=\"ECS3D panel\"/>",
        "Nur Tonspuren vergleichen": "Compare audio only<context=\"ECS3D panel\"/>",
        "ECS3D Lens auf Left und Right getrennt einstellen und neu analysieren. Bei bereits entzerrtem Material den Bildwinkel auf 0 lassen.": "Adjust ECS3D Lens separately on Left and Right, then analyse again. Leave corrected footage at zero FOV.<context=\"ECS3D panel\"/>",
        "Kontrolle bei Analyse": "Validation at analysis time<context=\"ECS3D panel\"/>",
        "Keine auffälligen Messpunkte": "No measurements above tolerance<context=\"ECS3D panel\"/>",
        "Nächsten auffälligen Messpunkt anzeigen": "Next measurement above tolerance<context=\"ECS3D panel\"/>",
        "Automatische Paare im Rechteck entfernen": "Remove automatic pairs inside a dragged rectangle<context=\"ECS3D panel\"/>",
        "Mindestens zehn Paare behalten": "Keep at least ten pairs<context=\"ECS3D panel\"/>",
        "Paar löschen": "Delete pair<context=\"ECS3D panel\"/>",
        "Paar hinzufügen": "Add pair<context=\"ECS3D panel\"/>",
        "Zwei Videos öffnen": "Open two videos<context=\"ECS3D panel\"/>",
        "Videos": "Videos<context=\"ECS3D panel\"/>",
        "Video links": "Left video<context=\"ECS3D panel\"/>",
        "Video rechts": "Right video<context=\"ECS3D panel\"/>",
        "Gleiches Ereignis in beiden Quellen (ab Frame 0)": "Same event in both sources (first frame = 0)<context=\"ECS3D panel\"/>",
        "Frame links": "Left frame<context=\"ECS3D panel\"/>",
        "Frame rechts": "Right frame<context=\"ECS3D panel\"/>",
        "Suchradius in Frames": "Search radius in frames<context=\"ECS3D panel\"/>",
        "Bewegung und vorhandenen Ton vergleichen": "Compare motion and available audio<context=\"ECS3D panel\"/>",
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
        "Entzerren und neu analysieren": "Rectify and reanalyze<context=\"ECS3D panel\"/>",
        "Feinjustage (Strg)": "Fine adjustment (Ctrl)<context=\"ECS3D panel\"/>",
        "Strg beim Ziehen für Feinjustage halten": "Hold Ctrl while dragging for fine adjustment<context=\"ECS3D panel\"/>",
        "Automatische Konvergenz wiederherstellen": "Restore automatic convergence<context=\"ECS3D panel\"/>",
        "Gespeicherte Konvergenz am Abspielkopf wiederherstellen. Zwischen Messpunkten wird interpoliert.": "Restore saved convergence at the playhead. Values between measurements are interpolated.<context=\"ECS3D panel\"/>",
        "Alt ziehen: Kurve im Bereich verschieben. Strg+Alt für Feinjustage.": "Alt-drag to offset the curve in range. Ctrl+Alt for fine adjustment.<context=\"ECS3D panel\"/>",
        "Konvergenz im Arbeitsbereich neu berechnen": "Auto convergence – Work area<context=\"ECS3D panel\"/>",
        "Automatische Konvergenz im Bereich wiederherstellen": "Restore automatic convergence in range<context=\"ECS3D panel\"/>",
        "Bereich verschieben": "Apply offset in range<context=\"ECS3D panel\"/>",
        "Zeitversatz am Anfang, in der Mitte und am Ende prüfen": "Check sync at start, middle and end<context=\"ECS3D panel\"/>",
        "Rechts (%) · leer = links": "Right (%) · blank = left<context=\"ECS3D panel\"/>",
        "Profil": "Profile<context=\"ECS3D panel\"/>",
        "Profil speichern": "Save profile<context=\"ECS3D panel\"/>",
        "Profil laden": "Load profile<context=\"ECS3D panel\"/>",
        "Zwei Trackingpunkte vorschlagen": "Suggest two tracking points<context=\"ECS3D panel\"/>",
        "Stabilisierung (%)": "Stabilization (%)<context=\"ECS3D panel\"/>",
        "Stärke anwenden": "Apply strength<context=\"ECS3D panel\"/>",
        "Bewegung analysieren und beide Augen stabilisieren": "Track and stabilize both eyes<context=\"ECS3D panel\"/>",
        "Dynamischer Bildbeschnitt": "Dynamic crop<context=\"ECS3D panel\"/>",
        "Höhenfehler der Ausgabe am Abspielkopf messen": "Measure output vertical error at playhead<context=\"ECS3D panel\"/>",
        "Manuelle Keyframes beim Ersetzen schützen": "Protect manual keyframes when replacing<context=\"ECS3D panel\"/>",
        "Kamera": "Camera<context=\"ECS3D panel\"/>",
        "Beide Augen gemeinsam stabilisieren": "Stabilize both eyes together<context=\"ECS3D panel\"/>",
        "Weitwinkel (%)": "Wide-angle correction (%)<context=\"ECS3D panel\"/>",
        "Gemeinsamer Zoom (%)": "Shared zoom (%)<context=\"ECS3D panel\"/>",
        "Stereo-Ausgabe vorbereiten": "Prepare stereo output<context=\"ECS3D panel\"/>",
        "Nach Tracking gemeinsam einpassen": "Auto-fit both eyes after tracking<context=\"ECS3D panel\"/>",
        "Im Tracker zwei Punkte wählen, analysieren und anwenden.": "Select two points in Tracker, analyze and apply.<context=\"ECS3D panel\"/>",
        "Geometrie am Abspielkopf automatisch justieren": "Auto-align geometry and set keyframe here<context=\"ECS3D panel\"/>",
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
        monitor.helpTip=rowsButton.helpTip=_Translate(monitorHint);
        if (panelGoals) panelGoals.refresh();
        for (var i=0;i<bindings.length;i++) bindings[i].widget.text=_Translate(bindings[i].text);
        var hint=_Translate("Strg beim Ziehen für Feinjustage halten");
        fineControl.helpTip=hint;
        restoreConvergence.helpTip=_Translate("Gespeicherte Konvergenz am Abspielkopf wiederherstellen. Zwischen Messpunkten wird interpoliert.");
        for (var j=0;j<sliders.length;j++) sliders[j].helpTip=hint+"\n"+_Translate("Alt ziehen: Kurve im Bereich verschieben. Strg+Alt für Feinjustage.");
        compare.text=_Translate(compareOriginal ? "Original aktiv · Korrektur einschalten" : "Original / Korrektur umschalten");
        panel.layout.layout(true);
    }
    language.onChange=function () {
        _Language();
        try { app.settings.saveSetting("ECS3D","language",language.selection.text); } catch (ignored) {}
    };
    var compareOriginal=false;
    var quick = panel.add("button",undefined,"Automatisch bearbeiten …");
    var batchButton=panel.add("button",undefined,"Stapelverarbeitung …");
    var compact = panel.add("checkbox",undefined,"Kompaktansicht");
    var area = panel.add("panel", undefined, "Zeitbereich der Komposition");
    area.orientation = "row";
    var scope = area.add("dropdownlist", undefined, ["Arbeitsbereich", "Eigene Sekunden", "Gesamte Analyse"]);
    scope.selection = 0;
    var times = area.add("group");
    times.add("statictext", undefined, "Von");
    var from = times.add("edittext", undefined, "");
    from.characters = 9;
    times.add("statictext", undefined, "s");
    times.add("statictext", undefined, "Bis (exkl.)");
    var to = times.add("edittext", undefined, "");
    to.characters = 9;
    times.add("statictext", undefined, "s");
    var customTimes=null, editingTimes=false;
    function _DisplayRange(comp) {
        var custom=scope.selection.index===1;
        if (editingTimes && !custom) customTimes=[from.text,to.text];
        if (custom!==editingTimes) {
            from.enabled=to.enabled=custom;
            if (custom && customTimes) {
                from.text=customTimes[0];
                to.text=customTimes[1];
            }
            editingTimes=custom;
        }
        if (custom) return;
        var range=comp && comp.layers ? _SelectedRange(comp) : null;
        var start=range ? String(Number(range[0].toFixed(6))) : "";
        var end=range ? String(Number(range[1].toFixed(6))) : "";
        if (from.text!==start) from.text=start;
        if (to.text!==end) to.text=end;
    }
    from.enabled=to.enabled=false;
    scope.onChange=function(){_DisplayRange(app.project && app.project.activeItem);};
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
        "Side-by-Side Half", "Top-and-Bottom Half", "Disparität / Fensterrisiko"], {name:"stereoView"});
    var depthLegend=panel.add("statictext",undefined,"Rot: davor · Grün: Bildebene · Blau: dahinter\nOrange: mögliches Randproblem · Grau: unsicher",{multiline:true});
    depthLegend.visible=false;
    function showDepthLegend(){
        var active=view.selection && view.selection.index===11;
        if (depthLegend.visible!==!!active) {
            depthLegend.visible=!!active;
            panel.layout.layout(true);
        }
    }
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
            effect.property(1).setValue(view.selection.index===11 ? 14 : view.selection.index+1);
            showDepthLegend();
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
    var monitorRow=panel.add("group");
    var monitor=monitorRow.add("checkbox",undefined,"3D-Monitor");
    var monitorHint="Vollbild auf dem zweiten Bildschirm. Windows: Win+Umschalt+Pfeil. Für Polfilter volle Auflösung und 1:1-Darstellung verwenden.";
    function videoSettings(){
        return app.run("prefs.get",{key:"video"});
    }
    function setVideo(key,value){
        app.run("prefs.set",{key:"video."+key,value:value});
    }
    function monitorActive(){
        var video=videoSettings();
        return video.enableOutput && video.device==="fullscreen";
    }
    try { monitor.value=monitorActive(); } catch (ignored) {}
    function selectView(index,reverse){
        updatingView=true;
        try {
            view.selection=index;
            swap.value=reverse;
        } finally { updatingView=false; }
        return _Preview();
    }
    function rememberMonitor(){
        if (!monitor.value || !view.selection) return;
        app.settings.saveSetting("ECS3D","monitorView",JSON.stringify({
            mode:view.selection.index,swap:swap.value
        }));
    }
    function restoreVideo(previous){
        setVideo("enableOutput",false);
        if (previous) {
            setVideo("device",previous.device);
            setVideo("outputDuringPlayback",previous.outputDuringPlayback);
            setVideo("enableOutput",previous.enableOutput);
        }
    }
    monitor.onClick=_Run(function(){
        var previous=videoSettings();
        var changedVideo=false;
        try {
            if (!monitor.value) {
                var saved=app.settings.haveSetting("ECS3D","previousVideo") ?
                    app.settings.getSetting("ECS3D","previousVideo") : "";
                var original=saved ? JSON.parse(saved) : null;
                changedVideo=true;
                restoreVideo(original);
                app.settings.saveSetting("ECS3D","previousVideo","");
                return _Translate("3D-Monitor ausgeschaltet");
            }
            var mode={mode:5,swap:false};
            if (app.settings.haveSetting("ECS3D","monitorView"))
                mode=JSON.parse(app.settings.getSetting("ECS3D","monitorView"));
            selectView(mode.mode,mode.swap);
            app.settings.saveSetting("ECS3D","previousVideo",JSON.stringify(previous));
            changedVideo=true;
            if (previous.enableOutput) setVideo("enableOutput",false);
            setVideo("device","fullscreen");
            setVideo("outputDuringPlayback",true);
            setVideo("enableOutput",true);
            rememberMonitor();
            return _Translate(monitorHint);
        } catch (error) {
            if (changedVideo) restoreVideo(previous);
            throw error;
        } finally { monitor.value=monitorActive(); }
    });
    function quickView(label,index){
        var button=monitorRow.add("button",undefined,label);
        button.preferredSize.width=index===5 ? 105 : 60;
        button.onClick=_Run(function(){
            var result=selectView(index,swap.value);
            rememberMonitor();
            return result;
        });
        return button;
    }
    var rowsButton=quickView("Zeilenweise",5);
    quickView("SBS ½",9);
    quickView("TAB ½",10);
    quickView("R/C",0);
    openPreview.onClick = swap.onClick = view.onChange = _Run(function(){
        if (updatingView) return status.text;
        var result=_Preview();
        rememberMonitor();
        return result;
    });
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
                } else if (effect.enabled && (name==="ECS3D Align" || name==="ECS3D Local Match" || name==="ECS3D Local Match Native" ||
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
        var w=source.width/2, h=source.height, packed=mode>=7 && mode<=10, horizontal=mode===7 || mode===9;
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
                display.property(1).setValue(mode===11 ? 14 : mode+1);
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
    var lastActiveComp=null;
    function _StopFollowing() {
        if (followTask !== null) app.cancelTask(followTask);
        followTask = null;
        delete $.global[followName];
    }
    function _FollowFrame() {
        followTask = null;
        if (!job) refreshUpdateNotice();
        try {
            var comp=app.project && app.project.activeItem;
            _DisplayRange(comp);
            if (!comp || !comp.layers) lastActiveComp=null;
            else if (!job) {
                // Reopening the same file reuses numeric IDs but replaces the comp object.
                var entered=comp!==lastActiveComp;
                lastActiveComp=comp;
                var restored=entered && RestoreStereoProperties(comp);
                if (restored || (follow.value && (entered || comp.id!==displayedComp))) read.onClick();
                else if (follow.value && Math.round(comp.time/comp.frameDuration)!==displayedFrame)
                    status.text=_ReadControls(true);
            }
        } catch (error) {
            status.text=String(error.message || error);
        } finally {
            if ($.global[followName]) followTask=app.scheduleTask("$.global."+followName+"()",250,false);
        }
    }
    follow.onClick = function () {
        if (follow.value) read.onClick();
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
    var motionSync=syncTab.add("checkbox",undefined,"Pixel Motion (subframe)");
    var fractional=syncTab.add("checkbox",undefined,"Subframe-Synchronisation (Bildmischung)");
    var findOffset=syncTab.add("button",undefined,"Bewegung und vorhandenen Ton vergleichen");
    var correctDrift=syncTab.add("button",undefined,"Kameradrift ausgleichen (experimentell)");
    correctDrift.onClick=_Run(function(){
        var pair=_SyncSources(), events=[];
        var curve=ClockCurve(pair.left,pair.right,pair.offset,events);
        if (!curve.length) return _Translate("Keine sichere Verbesserung");
        var comp=CreateStereoPair(pair.left,pair.right,pair.offset,motionSync.value,curve);
        _ShowPair(comp,PairOffset(comp.layer("Left"),comp.layer("Right"),pair.left.frameRate));
        syncInfo.text=curve.map(function(p){return p.offset.toFixed(3);}).join(" → ")+" fr";
        return syncInfo.text;
    });
    var driftButton=syncTab.add("button",undefined,"Zeitversatz am Anfang, in der Mitte und am Ende prüfen");
    driftButton.onClick=_Run(function(){
        var pair=_SyncSources(), radius=_SourceFrame(radiusField);
        if (radius<1 || radius>240) throw Error("Framebereich prüfen");
        var timing=StereoTiming(pair.left,pair.right,pair.offset);
        var samples=[], valid=true;
        for (var i=0;i<3;i++) {
            var center=timing.left+Math.round(i*(timing.frames-1)/2);
            try { samples.push(FindStereoOffset(pair.left,pair.right,center,pair.offset,radius)); }
            catch(error) {
                // A wider search also shortens the usable footage at either end.
                try {
                    if (radius<=12) throw error;
                    samples.push(FindStereoOffset(pair.left,pair.right,center,pair.offset,12));
                } catch(uncertain) { samples.push("?"); valid=false; }
            }
        }
        var message="R − L (fr)   "+samples.join("  →  ");
        if (valid && timing.frames>2*(97+2*radius))
            message+="   Δ "+(samples[2]-samples[0])+" fr";
        else message+="   Δ ?";
        syncInfo.text=message;
        return message;
    });
    var audioOffset=syncTab.add("button",undefined,"Nur Tonspuren vergleichen");
    var detectOrder=syncTab.add("button",undefined,"Augenfolge abschätzen");
    var swapEyes=syncTab.add("button",undefined,"Kopie mit vertauschten Augen erstellen");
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
        var a=_Number(leftFrame.text), b=_Number(rightFrame.text);
        if (a<0 || b<0) throw Error("Framebereich prüfen");
        var l=FractionalEye(left).source, r=FractionalEye(right).source;
        var timing=StereoTiming(l,r,b-a);
        if (a>=timing.left+timing.frames) throw Error("Framebereich prüfen");
        return {left:l,right:r,offset:b-a,
            center:Math.round((target.comp.time-left.startTime)*timing.fps)};
    }
    function _CompareSources(audioOnly,subframe) {
        if (subframe===undefined) subframe=fractional.value;
        syncInfo.text="";
        var pair=_SyncSources(), radius=_SourceFrame(radiusField);
        if (radius<1 || radius>240) throw Error("Framebereich prüfen");
        var audio=null,motion=null;
        pair.offset=Math.round(pair.offset);
        if (audioOnly || (pair.left.hasAudio && pair.right.hasAudio)) {
            try { audio=FindAudioOffset(pair,radius,subframe); }
            catch (error) { if (audioOnly) throw error; }
        }
        if (!audioOnly) {
            try { motion=FindStereoOffset(pair.left,pair.right,pair.center,pair.offset,radius,subframe); }
            catch (error) { if (audio===null) throw error; }
            // A peak at the search boundary can be a truncated match. Check a
            // second time window before preferring it over a clear audio peak.
            if (motion===null || Math.abs(motion-pair.offset)===radius ||
                (audio!==null && Math.abs(motion-audio)>1)) {
                var timing=StereoTiming(pair.left,pair.right,pair.offset);
                var windows=[timing.left+Math.floor(timing.frames/2),timing.left+timing.frames-1,timing.left];
                var previous=motion;
                motion=null;
                for (var i=0;i<windows.length;i++) {
                    if (Math.abs(windows[i]-pair.center)<=96) continue;
                    try {
                        var other=FindStereoOffset(pair.left,pair.right,windows[i],pair.offset,radius);
                        if (other===previous || (audio!==null && Math.abs(other-audio)<=1)) {
                            motion=other;
                            break;
                        }
                        previous=other;
                    } catch (error) { /* A static section cannot confirm the offset. */ }
                }
            }
        }
        var offset=motion===null ? audio : motion;
        if (subframe && audio!==null && motion!==null && Math.abs(audio-motion)<=0.5) offset=audio;
        if (offset!==null) offset=Math.round(offset*10000)/10000;
        if (offset===null) throw Error("Keine eindeutige Bewegung");
        leftFrame.text=String(Math.max(0,-offset));
        rightFrame.text=String(Math.max(0,offset));
        var conflict=motion!==null && audio!==null && Math.abs(motion-audio)>0.5;
        syncInfo.text=(conflict?"! ":"")+"Video "+(motion===null?"—":motion)+" · Audio "+
            (audio===null?"—":audio)+" · R − L = "+offset+" fr ("+(1000*offset/pair.left.frameRate).toFixed(2)+" ms)";
        return syncInfo.text;
    }
    findOffset.onClick=_Run(function(){return _CompareSources(false);});
    audioOffset.onClick=_Run(function(){return _CompareSources(true);});
    detectOrder.onClick=_Run(function(){
        if (job) return status.text;
        job=StartEyeOrder(_SyncSources());
        callback="ecs3dOrder"+Date.now();
        $.global[callback]=_Tick;
        _Busy(true);
        _Schedule();
        return "L/R …";
    });
    swapEyes.onClick=_Run(function(){
        var pair=_SyncSources(),comp;
        app.beginUndoGroup("ECS3D L/R");
        try { comp=CreateStereoPair(pair.right,pair.left,-pair.offset,motionSync.value); }
        finally { app.endUndoGroup(); }
        return _ShowPair(comp,-pair.offset);
    });
    applyOffset.onClick=_Run(function () {
        var pair=_SyncSources();
        app.beginUndoGroup("ECS3D Sync");
        var comp;
        try { comp=CreateStereoPair(pair.left,pair.right,pair.offset,motionSync.value); }
        finally { app.endUndoGroup(); }
        return _ShowPair(comp,pair.offset);
    });
    var analysis = tabs.add("tab", undefined, "Analyse");
    var geometry = tabs.add("tab", undefined, "Geometrie");
    var depthTab = tabs.add("tab", undefined, "Konvergenz");
    var color = tabs.add("tab", undefined, "Farbe");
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
    var depthModes=["Unverändert / manuell","Automatisch","Vordergrund auf Nullebene","Motiv auf Nullebene"];
    var depthMode = depthTab.add("dropdownlist",undefined,depthModes);
    depthMode.selection = 1;
    function _Input(row,label,value) {
        row.add("statictext",undefined,label);
        var field=row.add("edittext",undefined,String(value));
        field.characters=5;
        return field;
    }
    var cinema = tabs.add("tab",undefined,"Kamera");
    cinema.margins=[10,40,10,10];
    cinema.orientation="column";
    cinema.alignChildren=["fill","top"];
    var stabilize=cinema.add("checkbox",undefined,"Beide Augen gemeinsam stabilisieren");
    stabilize.value=true;
    var lensStrength=_Input(cinema.add("group"),"Weitwinkel (%)",0);
    var rightStrength=_Input(cinema.add("group"),"Rechts (%) · leer = links","");
    function _LensValues() {
        var left=_Bound(lensStrength,95);
        return [left,/\S/.test(rightStrength.text) ? _Bound(rightStrength,95) : left];
    }
    var format=cinema.add("dropdownlist",undefined,["Original","1.85:1","2.35:1","2.39:1"]);
    format.selection=0;
    var profileRow=cinema.add("group");
    var profileName=_Input(profileRow,"Profil","GoPro");
    profileName.characters=12;
    if (app.settings.haveSetting("ECS3D","lastCamera"))
        profileName.text=app.settings.getSetting("ECS3D","lastCamera");
    var saveProfile=profileRow.add("button",undefined,"Profil speichern");
    var loadProfile=profileRow.add("button",undefined,"Profil laden");
    var opticsModel=[[0,0,0,0],[0,0,0,0]];
    var calibrate=cinema.add("button",undefined,"Objektiv schätzen (experimentell)");
    calibrate.onClick=_Run(function(){
        var target=AlignmentTarget(), saved=ProjectAnalysis(target.layer);
        if (!saved || !saved.quality) throw Error(_Translate("Keine Analyse"));
        if (String(target.layer.containingComp.comment).indexOf("ECS3D.rectified")>=0)
            throw Error("Use the original stereo pair");
        var pooled={quality:saved.quality.slice()}, selected=app.project.selection || [];
        for (var i=0;i<selected.length;i++) {
            var comp=selected[i];
            if (!comp.layers || comp.id===target.layer.containingComp.id ||
                String(comp.comment).indexOf("ECS3D.rectified")>=0) continue;
            var other=comp.layer("Right");
            if (!other || other.width!==target.layer.width || other.height!==target.layer.height) continue;
            var extra=ProjectAnalysis(other);
            if (extra && extra.quality) pooled.quality=pooled.quality.concat(extra.quality);
        }
        var estimate=EstimateOptics(pooled,target.layer.width,target.layer.height);
        var m=estimate.model;
        var text=estimate.frames+" × L/R · "+estimate.before.toFixed(3)+" → "+estimate.after.toFixed(3)+
            "\nL [%, X, Y, P1, P2] "+m.slice(0,5).join(" / ")+"\nR [%, X, Y, P1, P2] "+m.slice(5).join(" / ");
        if (estimate.before-estimate.after<0.03) return _Translate("Keine sichere Verbesserung");
        if (confirm(text)) {
            lensStrength.text=String(m[0]);
            rightStrength.text=String(m[5]);
            opticsModel=[m.slice(1,5),m.slice(6)];
        }
        return text;
    });
    var editOptics=cinema.add("button",undefined,"Optisches Zentrum / P1 / P2");
    editOptics.onClick=function(){
        var box=new Window("dialog",editOptics.text);
        var fields=["X (%)","Y (%)","P1 (%)","P2 (%)"].map(function(label,i){
            var row=box.add("group");
            return [_Input(row,"L "+label,opticsModel[0][i]),_Input(row,"R "+label,opticsModel[1][i])];
        });
        box.add("button",undefined,"OK").onClick=function(){
            try {
                var values=[[],[]];
                for (var i=0;i<4;i++) for (var eye=0;eye<2;eye++) {
                    var n=_Number(fields[i][eye].text);
                    if (Math.abs(n)>(i<2?20:5)) throw Error(i<2?"±20 %":"±5 %");
                    values[eye].push(n);
                }
                opticsModel=values;
                box.close(1);
            } catch(error){alert(String(error));}
        };
        box.show();
    };
    function _ProfileKey() {
        var name=profileName.text.replace(/^\s+|\s+$/g,"");
        if (!name) throw Error("Enter a camera profile name.");
        return "lens."+encodeURIComponent(name);
    }
    saveProfile.onClick=_Run(function(){
        var values=_LensValues();
        app.settings.saveSetting("ECS3D",_ProfileKey(),JSON.stringify({
            optics:opticsModel,left:values[0],right:rightStrength.text,format:format.selection.index
        }));
        app.settings.saveSetting("ECS3D","lastCamera",profileName.text);
        return saveProfile.text+" · "+profileName.text;
    });
    loadProfile.onClick=_Run(function(){
        var key=_ProfileKey();
        if (!app.settings.haveSetting("ECS3D",key)) throw Error("Unknown camera profile.");
        var saved=JSON.parse(app.settings.getSetting("ECS3D",key));
        opticsModel=saved.optics || [[0,0,0,0],[0,0,0,0]];
        lensStrength.text=String(saved.left);
        rightStrength.text=saved.right;
        format.selection=saved.format;
        app.settings.saveSetting("ECS3D","lastCamera",profileName.text);
        return loadProfile.text+" · "+profileName.text;
    });
    function _CinemaWidth(w,h) {
        var ratio=[0,1.85,2.35,2.39][format.selection.index];
        return ratio ? 2*Math.round(h*ratio/2) : w;
    }
    var rectifyButton=cinema.add("button",undefined,"Entzerren und neu analysieren");
    function _RectifiedPair() {
        var target=AlignmentTarget(), active=target.comp, source=target.layer.containingComp;
        var strengths=_LensValues(), h=source.height,w=target.layer.width;
        var width=_CinemaWidth(w,h), canvas=Math.max(w,width);
        if (!(strengths[0] || strengths[1] || opticsModel.some(function(row){return row[2] || row[3];})) || source.pixelAspect!==1 || source.width!==2*w)
            throw Error("Select a positive correction and a square-pixel stereo pair.");
        if ((source.comment || "").indexOf("ECS3D.rectified")>=0)
            throw Error("Open the original stereo pair to change lens correction.");
        var created=[], inputs=[], prefix="ECS3D "+Date.now()+" ";
        function make(label,size) {
            var comp=app.project.items.addComp(prefix+label,size,h,1,source.duration,1/source.frameDuration);
            created.push(comp);
            return comp;
        }
        app.beginUndoGroup("ECS3D Rectify");
        try {
            for (var i=0;i<2;i++) {
                var side=i ? "Right" : "Left", eye=source.layer(side);
                if (!eye || !eye.source || eye.width!==w || eye.height!==h ||
                    eye.timeRemapEnabled || Math.abs(eye.stretch-100)>0.0001)
                    throw Error("Requires matching Left and Right sources at normal speed.");
                var optics=make(side+" optics",canvas);
                var raw=optics.layers.add(eye.source);
                raw.startTime=eye.startTime;
                raw.inPoint=eye.inPoint;
                raw.outPoint=eye.outPoint;
                if (raw.hasAudio) raw.audioEnabled=eye.audioEnabled;
                var filter=optics.layers.addSolid([0,0,0],"ECS3D Lens",canvas,h,1,source.duration);
                created.push(filter.source);
                filter.adjustmentLayer=true;
                var lens=filter.property("ADBE Effect Parade").addProperty("ECS3D Preview");
                lens.property(1).setValue(13);
                lens.property(4).setValue(strengths[i]);
                lens.property(5).setValue(100*w/canvas);
                for (var axis=0;axis<4;axis++) lens.property(18+axis).setValue(opticsModel[i][axis]);
                var input=make(side+" rectified",width);
                input.layers.add(optics);
                inputs.push(input);
            }
            var pair=CreateStereoPair(inputs[0],inputs[1],0);
            created.push(pair);
            pair.name=prefix+"Rectified "+strengths.join("-")+"%";
            pair.comment+="\nECS3D.rectified";
            for (var j=0;j<2;j++) {
                var name=j ? "Right" : "Left";
                pair.layer(name).inPoint=source.layer(name).inPoint;
                pair.layer(name).outPoint=source.layer(name).outPoint;
            }
            pair.workAreaDuration=active.workAreaDuration;
            pair.workAreaStart=active.workAreaStart;
            pair.time=active.time;
        } catch(error) {
            for (var k=created.length-1;k>=0;k--) created[k].remove();
            throw error;
        } finally {app.endUndoGroup();}
        lensStrength.text="0";
        rightStrength.text="";
        format.selection=0;
        _Preview();
    }
    rectifyButton.onClick=_Run(function(){
        if (job) return status.text;
        _AnalysisSelection();
        _RectifiedPair();
        _StartAnalysis(false);
        return status.text;
    });
    var marginZoom=_Input(cinema.add("group"),"Gemeinsamer Zoom (%)",100);
    var depthLab=cinema.add("button",undefined,"Tiefenkompression / Pop-out (experimentell)");
    depthLab.onClick=_Run(function(){
        var target=AlignmentTarget(), source=target.layer.containingComp;
        var time=target.comp.time;
        var name=source.name+" · Depth "+Date.now();
        var output=null, preview=null;
        app.beginUndoGroup("ECS3D Depth");
        try {
            output=app.project.items.addComp(name,source.width,source.height,source.pixelAspect,
                source.duration,1/source.frameDuration);
            var layer=output.layers.add(source);
            layer.name="ECS3D Depth / Frame Break";
            var effects=layer.property("ADBE Effect Parade"), nativeDepth=null;
            try {
                nativeDepth=effects.addProperty("ECS3D Local Match Native");
                nativeDepth.property(20).setValue(2);
                nativeDepth.property(21).setValue(0);
            } catch (unavailable) {
                if (nativeDepth) nativeDepth.remove();
                var effect=effects.addProperty("ECS3D Preview");
                effect.property(1).setValue(15);
                effect.property(8).setValue(0);
            }
            preview=app.project.items.addComp(name+" · Red/Cyan",source.width/2,source.height,
                source.pixelAspect,source.duration,1/source.frameDuration);
            var display=preview.layers.add(output);
            display.property("ADBE Transform Group").property("ADBE Position").setValue([source.width/2,source.height/2]);
            display.property("ADBE Effect Parade").addProperty("ECS3D Preview").property(1).setValue(1);
            preview.time=output.time=time;
            preview.openInViewer();
            output.openInViewer();
            layer.selected=true;
            return _Translate("Effekteinstellungen öffnen");
        } catch(error) {
            if (preview) preview.remove();
            if (output) output.remove();
            throw error;
        } finally {app.endUndoGroup();}
    });
    var cinemaButton=cinema.add("button",undefined,"Stereo-Ausgabe vorbereiten");
    var chooseTracks=cinema.add("button",undefined,"Zwei Trackingpunkte vorschlagen");
    chooseTracks.onClick=_Run(chooseCameraPoints);
    function chooseCameraPoints() {
        var comp=app.project.activeItem, state=app.run("track.status",{});
        if (!comp || !/^ECS3D [0-9]+ L motion$/.test(comp.name) || !state.tracker ||
            state.layer!==comp.layer("Camera").id || state.tracker.points.length!==2)
            throw Error("Select the Camera stabilization tracker.");
        if (state.tracker.points.some(function(point){return point.keys>0;}))
            throw Error("Tracker already contains measurements.");
        var image=comp.layer("Camera"), w=80, h=Math.max(16,Math.round(w*image.height/image.width));
        var pixels=[], probe=comp.layers.addText("ECS3D"), batch=400;
        try {
            probe.enabled=false;
            var text=probe.property("ADBE Text Properties").property("ADBE Text Document");
            while (pixels.length<w*h)
                if (!SampleEye(text,image,0,w,h,pixels,batch,false)) batch=Math.max(10,Math.floor(batch/2));
        } finally { probe.remove(); image.selected=true; }
        // Two separated corners constrain rotation and scale better than nearby edges.
        var best=[null,null], scores=[0,0];
        for (var y=3;y<h-3;y++) for (var x=3;x<w-3;x++) {
            if (Math.abs(x-w/2)<w/8) continue;
            var xx=0,yy=0,xy=0,side=x<w/2?0:1;
            for (var dy=-1;dy<=1;dy++) for (var dx=-1;dx<=1;dx++) {
                var k=(y+dy)*w+x+dx;
                var gx=pixels[k+1][3]-pixels[k-1][3], gy=pixels[k+w][3]-pixels[k-w][3];
                xx+=gx*gx; yy+=gy*gy; xy+=gx*gy;
            }
            var score=(xx*yy-xy*xy)/(xx+yy+1e-9);
            if (score>scores[side]) {
                scores[side]=score;
                best[side]=[(x+0.5)*image.width/w,(y+0.5)*image.height/h];
            }
        }
        if (!best[0] || !best[1]) throw Error("Insufficient tracking detail.");
        comp.time=0;
        var size=Math.max(24,Math.round(image.width/30));
        for (var i=0;i<2;i++) app.run("track.setPoint",{point:i+1,center:best[i],
            featureSize:[size,size],searchSize:[size*3,size*3]});
        return best.join(" / ");
    }
    var strengthRow=cinema.add("group");
    var stability=_Input(strengthRow,"Stabilisierung (%)",100);
    var applyStrength=strengthRow.add("button",undefined,"Stärke anwenden");
    function _SetStability(comp,percent) {
        if (!comp || !/^ECS3D [0-9]+ L motion$/.test(comp.name)) throw Error("Open ECS3D L motion.");
        var image=comp.layer("Camera"), transform=image.transform;
        var baseScale=Math.max(100,100*comp.width/image.width);
        var controls=[transform.anchorPoint,transform.position,transform.rotation,transform.scale];
        var neutral=[[image.width/2,image.height/2,0],[comp.width/2,comp.height/2,0],0,[baseScale,baseScale,100]];
        var marker="/* ECS3D stability */";
        var previous=controls.map(function(p){return p.expression || "";});
        if (previous.some(function(code){return code && code.indexOf(marker)!==0;}))
            throw Error("Camera has custom expressions.");
        app.beginUndoGroup("ECS3D Camera");
        try {
            for (var i=0;i<controls.length;i++) {
                var prop=controls[i];
                prop.expression=percent===100 ? "" : marker+"linear("+percent+",0,100,"+JSON.stringify(neutral[i])+",value)";
                prop.valueAtTime(comp.time,false);
                if (prop.expressionError) throw Error(prop.expressionError);
            }
        } catch(error) {
            for (var j=0;j<controls.length;j++) controls[j].expression=previous[j];
            throw error;
        } finally {app.endUndoGroup();}
    }
    applyStrength.onClick=_Run(function(){
        _SetStability(app.project.activeItem,_Bound(stability,100));
        return fitBothEyes();
    });
    var trackCamera=cinema.add("button",undefined,"Bewegung analysieren und beide Augen stabilisieren");
    trackCamera.onClick=_Run(function(){
        if (job) return status.text;
        var tracking=startTracking();
        job={tracking:tracking,step:function(){
            return pollTracking() || {done:true,quickResult:app.project.activeItem.name};
        }};
        callback="ecs3dTracking"+Date.now();
        $.global[callback]=_Tick;
        _Busy(true);
        _Schedule();
        return trackCamera.text;
    });
    function startTracking(blocking) {
        var comp=app.project.activeItem;
        if (!comp || !/^ECS3D [0-9]+ L motion$/.test(comp.name))
            throw Error("Open ECS3D L motion.");
        var state=app.run("track.status",{});
        if (!state.tracker || state.layer!==comp.layer("Camera").id || state.tracker.settings.kind!=="stabilize")
            throw Error("Select the Camera stabilization tracker.");
        var percent=_Bound(stability,100);
        if (state.running) throw Error(trackCamera.text+" …");
        app.run("track.analyze",{start:0,end:comp.duration-comp.frameDuration,wait:!!blocking});
        return {comp:comp,layer:state.layer,uid:state.tracker.uid,percent:percent,frames:Math.round(comp.duration/comp.frameDuration)-1};
    }
    function pollTracking(){
        var tracking=job.tracking, state=app.run("track.status",{}), p=state.progress;
        if (!state.tracker || state.layer!==tracking.layer || state.tracker.uid!==tracking.uid)
            throw Error("Select the Camera stabilization tracker.");
        var total=(p && p.total) || tracking.frames;
        var done=p ? p.done : 0;
        if (p && p.error) throw Error(String(p.error));
        if (p && (p.cancelled || p.lowConfidenceStop)) throw Error(trackCamera.text+" · "+done+" / "+total);
        if (state.running) {
            return {percent:Math.min(99,Math.floor(100*done/Math.max(1,total))),
                label:trackCamera.text, count:done+" / "+total};
        }
        job.tracking=null;
        for (var i=0;i<state.tracker.points.length;i++){
            var keys=state.tracker.points[i].keys;
            if (keys<tracking.frames+1) throw Error(trackCamera.text+" · "+keys+" / "+(tracking.frames+1));
        }
        tracking.comp.openInViewer();
        app.run("track.apply",{dimensions:"xy"});
        _SetStability(tracking.comp,tracking.percent);
        fitBothEyes();
        return null;
    }
    var fitCamera=cinema.add("button",undefined,"Nach Tracking gemeinsam einpassen");
    var inspectOutput=cinema.add("button",undefined,"Höhenfehler der Ausgabe am Abspielkopf messen");
    inspectOutput.onClick=_Run(function(){
        var target=AlignmentTarget();
        var sample=MeasureStereoOutput(target,target.comp.time,false);
        return OutputStatsText(sample.after)+" · "+(sample.scale*100)+" %";
    });
    var qualityTab=tabs.add("tab",undefined,"Prüfung");
    qualityTab.margins=[10,40,10,10];
    qualityTab.orientation="column";
    qualityTab.alignChildren=["fill","top"];
    var qualityButton=qualityTab.add("button",undefined,"Qualitätsbericht");
    qualityButton.onClick=_Run(function(){
        var target=AlignmentTarget(), saved=ProjectAnalysis(target.layer);
        if (!saved || !saved.quality || !saved.quality.length) throw Error(_Translate("Keine Analyse"));
        var dialog=new Window("dialog",_Translate("Qualitätsbericht"));
        dialog.alignChildren=["fill","top"];
        var summary=dialog.add("statictext",undefined,"");
        var list=dialog.add("listbox",undefined,[]);
        list.preferredSize=[640,300];
        TrackEdgeRegions(saved.quality);
        var times=[], before=0, after=0, count=0, warnings=0;
        function number(n){return typeof n==="number" ? n.toFixed(2) : "–";}
        for (var i=0;i<saved.quality.length;i++) {
            var q=saved.quality[i], depth=q.depth || {}, test=q.validation || {};
            var a=test.count?test.before:q.beforePx, b=test.count?test.after:q.afterPx;
            var tail=test.count?test.p95:q.p95Px;
            var time=saved.keys[i][0]+target.layer.startTime;
            if (typeof a==="number" && typeof b==="number") {before+=a;after+=b;count++;}
            var warning=depth.edge || depth.exceeded || tail>(saved.depthOptions && saved.depthOptions.tolerance || 2);
            if (warning) warnings++;
            times.push(time);
            list.add("item",(warning?"! ":"")+time.toFixed(3)+" s   "+number(a)+" → "+number(b)+
                " px   P95 "+number(tail)+" px   "+number(depth.front)+" … "+number(depth.back)+" %"+
                (depth.edge?"   "+_Translate("Bildrand")+" "+(depth.regions || []).map(function(r){return r.side+r.id;}).join(","):"")+(depth.exceeded?"   "+_Translate("Tiefenbudget"):""));
        }
        summary.text=(count?number(before/count)+" → "+number(after/count)+" px   ":"")+"! "+warnings+" / "+times.length;
        var clock=saved.depthOptions && saved.depthOptions.clock;
        if (clock) {
            dialog.add("statictext",undefined,"Sync · "+(clock.curve.length?
                clock.curve.map(function(p){return p.offset.toFixed(2);}).join(" → ")+" fr":"fixed"));
            if (clock.events.length) dialog.add("edittext",undefined,clock.events.map(function(e){
                return e.eye+" #"+e.frame+" "+e.kind;
            }).join(", "),{readonly:true});
        }
        list.selection=0;
        var go=dialog.add("button",undefined,_Translate("Zeitpunkt anzeigen"));
        go.onClick=list.onDoubleClick=function(){if(list.selection)dialog.close(1);};
        if (dialog.show()===1 && list.selection) {
            target.comp.openInViewer();
            target.comp.time=times[list.selection.index];
            read.onClick();
        }
        return status.text;
    });
    var checkInterval=_Input(qualityTab.add("group"),"Intervall (Sekunden)",5);
    var autoInspect=qualityTab.add("checkbox",undefined,"Nach Bereichsanalyse automatisch prüfen");
    autoInspect.value=false;
    var checkOutput=qualityTab.add("button",undefined,"Ausgabe im gewählten Bereich nachmessen");
    qualityTab.add("statictext",undefined,"Eingang → Ausgabe · unabhängige Messpunkte");
    var report=qualityTab.add("edittext",undefined,"",{multiline:true,readonly:true,scrolling:true});
    report.preferredSize=[320,170];
    var jumpWorst=qualityTab.add("button",undefined,"Zum größten P95-Höhenfehler");
    jumpWorst.enabled=false;
    var worstOutput=null;
    checkOutput.onClick=_Run(function(){
        if (job) return status.text;
        var target=AlignmentTarget();
        return beginOutputCheck(target,_SelectedRange(target.comp));
    });
    function beginOutputCheck(target,range) {
        var pending=StartOutputCheck(target,range,_Number(checkInterval.text),function(lines,worst){
            report.text=lines.join("\n");
            worstOutput=worst ? {comp:target.comp,time:worst.time} : null;
            jumpWorst.enabled=!!worst;
        });
        report.text="";
        worstOutput=null;
        jumpWorst.enabled=false;
        job=pending;
        job.outputCheck=true;
        callback="ecs3dOutputCheck"+Date.now();
        $.global[callback]=_Tick;
        _Busy(true);
        bar.value=0;
        _Schedule();
        return "0 %";
    }
    jumpWorst.onClick=_Run(function(){
        worstOutput.comp.openInViewer();
        worstOutput.comp.time=worstOutput.time;
        return status.text;
    });
    fitCamera.onClick=_Run(fitBothEyes);
    function fitBothEyes() {
        var active=app.project.activeItem;
        var prefix=active.name.match(/^ECS3D [0-9]+ /);
        if (!prefix) throw Error("Open an ECS3D Cinema composition.");
        function find(label) {
            for (var i=1;i<=app.project.numItems;i++) {
                var item=app.project.item(i);
                if (item.name===prefix[0]+label) return item;
            }
            throw Error("Missing "+label);
        }
        var motion=find("L motion"), image=motion.layer("Camera");
        var transform=image.property("ADBE Transform Group"), zoom=1;
        var cx=motion.width/2, cy=motion.height/2;
        function sample(name,time) {return transform.property(name).valueAtTime(time,false);}
        for (var frame=0;frame<Math.round(motion.duration/motion.frameDuration);frame++) {
            var time=frame*motion.frameDuration;
            var anchor=sample("ADBE Anchor Point",time), pos=sample("ADBE Position",time);
            var scale=sample("ADBE Scale",time), angle=sample("ADBE Rotate Z",time)*Math.PI/180;
            var c=Math.cos(angle), s=Math.sin(angle), dx=cx-pos[0], dy=cy-pos[1];
            var sx=scale[0]/100, sy=scale[1]/100;
            var x=anchor[0]+(c*dx+s*dy)/sx, y=anchor[1]+(c*dy-s*dx)/sy;
            var mx=Math.min(x,image.width-x), my=Math.min(y,image.height-y);
            if (!(mx>0 && my>0 && sx>0 && sy>0)) throw Error("Check tracker at frame "+frame);
            zoom=Math.max(zoom,(Math.abs(c)*cx+Math.abs(s)*cy)/(mx*sx),
                (Math.abs(s)*cx+Math.abs(c)*cy)/(my*sy));
        }
        var percent=Math.ceil(zoom*10000)/100;
        if (percent>400) throw Error("Check tracker: zoom > 400%");
        var left=find("L framing").layer(1), right=find("R framing").layer(1);
        app.beginUndoGroup("ECS3D Cinema Zoom");
        try {
            left.transform.scale.setValue([percent,percent]);
            right.transform.scale.setValue([percent,percent]);
            find("Cinema Anaglyph").openInViewer();
        } finally {app.endUndoGroup();}
        return percent+" %";
    }
    cinemaButton.onClick=_Run(prepareCinema);
    function prepareCinema(output) {
        var source=AlignmentTarget().layer.containingComp;
        var strengths=_LensValues();
        if (strengths[0] || strengths[1]) return _Translate("Entzerren und neu analysieren");
        var w=source.width/2,h=source.height,width=_CinemaWidth(w,h),height=h;
        var zoom=_Bound(marginZoom,400);
        if (zoom<100 || source.pixelAspect!==1 || w%1) throw Error("Requires square pixels, full SBS and zoom >= 100%.");
        var created=[], eyes=[], master, trackerComp;
        var prefix="ECS3D "+Date.now()+" ";
        function make(label,x,y) {
            var item=app.project.items.addComp(prefix+label,x,y,1,source.duration,1/source.frameDuration);
            created.push(item);
            return item;
        }
        function position(layer,x,y) {
            layer.property("ADBE Transform Group").property("ADBE Position").setValue([x,y]);
        }
        app.beginUndoGroup("ECS3D Cinema");
        try {
            for (var i=0;i<2;i++) {
                var side=i ? "R" : "L";
                var isolated=make(side+" input",w,h);
                var input=isolated.layers.add(source);
                position(input,i ? 0 : w,h/2);
                if (i && input.hasAudio) input.audioEnabled=false;
                var motion=make(side+" motion",width,height);
                var image=motion.layers.add(isolated);
                if (width>w) image.transform.scale.setValue([100*width/w,100*width/w]);
                image.name="Camera";
                if (!i) {
                    master=image;
                    trackerComp=motion;
                } else if (stabilize.value) {
                    var transform=image.property("ADBE Transform Group");
                    var names=["anchorPoint","position","rotation","scale"];
                    var ids=["ADBE Anchor Point","ADBE Position","ADBE Rotate Z","ADBE Scale"];
                    for (var j=0;j<ids.length;j++) {
                        var prop=transform.property(ids[j]);
                        prop.expression='comp('+JSON.stringify(trackerComp.name)+').layer("Camera").transform.'+names[j];
                        prop.valueAtTime(0,false);
                        if (prop.expressionError) throw Error(prop.expressionError);
                    }
                }
                var eye=make(side+" framing",width,height);
                eye.layers.add(motion).property("ADBE Transform Group").property("ADBE Scale").setValue([zoom,zoom]);
                eyes.push(eye);
            }
            var pair=make("Cinema SBS",2*width,height);
            for (var n=0;n<2;n++) {
                var layer=pair.layers.add(eyes[n]);
                layer.name=n ? "Right" : "Left";
                position(layer,(n+0.5)*width,height/2);
            }
            var preview=make("Cinema Anaglyph",width,height);
            var display=preview.layers.add(pair);
            if (output) output.preview=preview;
            position(display,width,height/2);
            display.property("ADBE Effect Parade").addProperty("ECS3D Preview").property(1).setValue(1);
            if (stabilize.value) {
                trackerComp.openInViewer();
                trackerComp.time=0;
                master.selected=true;
                app.run("track.new",{layer:"Camera",kind:"stabilize",rotation:true,scale:true});
                return _Translate("Im Tracker zwei Punkte wählen, analysieren und anwenden.");
            }
            preview.openInViewer();
            return pair.name;
        } catch(error) {
            for (var k=created.length-1;k>=0;k--) created[k].remove();
            throw error;
        } finally {app.endUndoGroup();}
    }
    var budget=depthTab.add("group");
    var front=_Input(budget,"Vor der Leinwand (%)",1);
    var back=_Input(budget,"Dahinter (%)",2);
    var timing=depthTab.add("group");
    var weight=_Input(timing,"Gewicht vorn (%)",50);
    var smooth=_Input(timing,"Glättung (s)",2);
    var depthOffset=_Input(depthTab.add("group"),"Tiefenversatz (% der Breite, + weiter hinten)",0);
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
    function readDepthOffset(field) {
        var value=_Number(field.text);
        if (!isFinite(value) || Math.abs(value)>100) throw Error("-100 … +100 %");
        return value;
    }
    function goalControls(parent,initial) {
        var names=["Standard","Cinema","Präzision","Bildausschnitt","Komfort","Pop-out","Eigene Gewichtung"];
        var labels=[_Translate("Bildruhe"),_Translate("Beschnitt"),_Translate("Tiefenbudget"),
            _Translate("Bildrand"),_Translate("Formtreue")];
        var saved={goal:initial.goal||0,weights:GoalWeights(initial).slice()};
        var button=parent.add("button",undefined,"");
        function refresh(){button.text=_Translate("Optimierungsziel")+" · "+_Translate(names[saved.goal]);}
        button.onClick=function(){
            var box=new Window("dialog",_Translate("Optimierungsziel"));
            box.alignChildren=["fill","top"];
            var preset=box.add("dropdownlist",undefined,names.map(function(name){return _Translate(name);}));
            preset.selection=saved.goal;
            var fields=labels.map(function(label,i){
                return _Input(box.add("group"),label+" (0–10)",saved.weights[i]);
            });
            function update(){
                var index=preset.selection.index;
                for (var i=0;i<fields.length;i++) {
                    if (index<6) fields[i].text=String(stereoGoals[index][i]);
                    fields[i].enabled=index===6;
                }
            }
            preset.onChange=update;
            update();
            var actions=box.add("group");
            var ok=actions.add("button",undefined,"OK");
            actions.add("button",undefined,_Translate("Abbrechen"),{name:"cancel"});
            ok.onClick=function(){
                try {
                    var values=fields.map(function(field){return _Bound(field,10);});
                    saved={goal:preset.selection.index,weights:values};
                    refresh();
                    box.close(1);
                } catch(error){alert(String(error));}
            };
            box.show();
        };
        refresh();
        return {refresh:refresh,read:function(){return saved;},restore:function(value){
            saved={goal:value.goal||0,weights:GoalWeights(value).slice()};
            refresh();
        }};
    }
    function convergenceControls(dialog) {
        var goals=goalControls(dialog,panelGoals.read());
        var box=dialog.add("panel",undefined,_Translate("Konvergenz"));
        box.orientation="column";
        box.alignChildren=["fill","top"];
        var mode=box.add("dropdownlist",undefined,depthModes.map(function(label){return _Translate(label);}));
        mode.selection=depthMode.selection.index;
        var limits=box.add("group");
        var near=_Input(limits,_Translate("Vor der Leinwand (%)"),front.text);
        var far=_Input(limits,_Translate("Dahinter (%)"),back.text);
        var subject=box.add("group");
        var x=_Input(subject,_Translate("Motiv X (%)"),focusX.text);
        var y=_Input(subject,_Translate("Y (%)"),focusY.text);
        var offset=_Input(box.add("group"),_Translate("Tiefenversatz (% der Breite, + weiter hinten)"),depthOffset.text);
        var timing=box.add("group");
        var smoothing=_Input(timing,_Translate("Glättung (s)"),smooth.text);
        var priority=_Input(timing,_Translate("Gewicht vorn (%)"),weight.text);
        mode.onChange=function(){
            var index=mode.selection.index;
            subject.enabled=index===3;
            priority.enabled=index===1;
            offset.enabled=smoothing.enabled=index!==0;
        };
        mode.onChange();
        var temporal=box.add("checkbox",undefined,_Translate("Keyframes gemeinsam optimieren"));
        temporal.value=joint.value;
        var windowMask=box.add("checkbox",undefined,_Translate("Floating Window automatisch setzen"));
        windowMask.value=floating.value;
        function readOptions(){
            return {goal:goals.read().goal,weights:goals.read().weights,joint:temporal.value,window:windowMask.value,mode:mode.selection.index,front:_Bound(near,100),back:_Bound(far,100),
                x:_Bound(x,100),y:_Bound(y,100),offset:readDepthOffset(offset),
                smooth:_Bound(smoothing,3600),weight:_Bound(priority,100)};
        }
        readOptions.restore=function(saved){
            goals.restore(saved);
            mode.selection=saved.mode;
            temporal.value=saved.joint!==false;
            windowMask.value=saved.window===undefined ? floating.value : !!saved.window;
            near.text=String(saved.front);
            far.text=String(saved.back);
            x.text=String(saved.x);
            y.text=String(saved.y);
            offset.text=String(saved.offset || 0);
            smoothing.text=String(saved.smooth);
            priority.text=String(saved.weight);
            mode.onChange();
        };
        return readOptions;
    }
    function _DepthOptions() {
        return {goal:panelGoals.read().goal,weights:panelGoals.read().weights,mode:depthMode.selection.index,offset:readDepthOffset(depthOffset),front:_Bound(front,100),back:_Bound(back,100),
            weight:_Bound(weight,100),smooth:_Bound(smooth,3600),x:_Bound(focusX,100),y:_Bound(focusY,100),
            joint:joint.value,geometrySmooth:_Bound(geometrySmooth,3600),tolerance:_Bound(tolerance,100),validateGeometry:validateGeometry.value,
            wasm:wasmAnalysis.value,fine:fine.value,adaptive:adaptive.value,window:floating.value,
            protectManual:protectManual.value,colorSmooth:_Bound(colorSmooth,3600)};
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
    var measurementTimes=diagnostics.add("dropdownlist",undefined,[]);
    var nextProblem=diagnostics.add("button",undefined,"Nächsten auffälligen Messpunkt anzeigen");
    var measurementFrames=[],changingMeasurement=false;
    var diagnosticLabel=diagnostics.add("statictext",undefined,"Messpunkt auswählen");
    var map=diagnostics.add("panel");
    map.preferredSize=[380,144];
    var chart=diagnostics.add("panel");
    chart.preferredSize=[380,54];
    var validationLabel=diagnostics.add("statictext",undefined,"");
    var pointRow=diagnostics.add("group");
    var pointIndex=_Input(pointRow,"Paar",1);
    var loadPoint=pointRow.add("button",undefined,"Paar anzeigen");
    loadPoint.helpTip=_Translate("Im Bild bearbeiten");
    var coordinates=diagnostics.add("group");
    var coordinatesFields=["L x","L y","R x","R y"].map(function(label){return _Input(coordinates,label,0);});
    var pairActions=diagnostics.add("group");
    var addPair=pairActions.add("button",undefined,"Paar hinzufügen");
    var deletePair=pairActions.add("button",undefined,"Paar löschen");
    var worstPair=pairActions.add("button",undefined,"Max |Δy|");
    var excludeArea=diagnostics.add("checkbox",undefined,"Automatische Paare im Rechteck entfernen");
    var corner=null;
    var updatePoint=diagnostics.add("button",undefined,"Paar übernehmen");
    var readOverlay=diagnostics.add("button",undefined,"Bildpunkte in die Felder übernehmen");
    var refit=diagnostics.add("button",undefined,"Geometrie an diesem Justagepunkt neu optimieren");
    var graph=null;
    function _ReviewFrames(target,saved) {
        var frames={},duration=target.comp.frameDuration;
        var limit=saved && saved.depthOptions && saved.depthOptions.tolerance;
        if (typeof limit!=="number") limit=2;
        if (settingsLayer===target.layer.id && tolerance) limit=_Bound(tolerance,100);
        function collect(time,q) {
            if (!q || !q.references || !q.references.length) return;
            var frame=Math.round((target.layer.startTime+time)/duration);
            frames[frame]=q;
        }
        if (saved && saved.quality) {
            for (var i=0;i<saved.keys.length;i++) collect(saved.keys[i][0],saved.quality[i]);
        }
        if (saved && saved.editedFrames) {
            for (var j=0;j<saved.editedFrames.length;j++) collect(saved.editedFrames[j].time,saved.editedFrames[j].quality);
        }
        var controls=[],width=target.layer.width;
        for (var f in frames) if (frames.hasOwnProperty(f)) {
            if (!controls.length) for (var id=1;id<=5;id++) controls.push(target.property(id));
            var q=frames[f],key=[Number(f)*duration];
            for (var k=0;k<controls.length;k++) key.push(controls[k].valueAtTime(key[0],true));
            var errors=q.references.map(function(r){
                return Math.abs(VerticalError({x:r[2],y:r[3],target:r[1]},key,width));
            });
            var p95=Quantile(errors,0.95);
            frames[f]={count:errors.length,p95:p95,warning:p95>limit,limit:limit};
        }
        return frames;
    }
    nextProblem.onClick=_Run(function(){
        var target=AlignmentTarget(),comp=target.comp;
        var frames=_ReviewFrames(target,ProjectAnalysis(target.layer));
        var current=Math.round(comp.time/comp.frameDuration),next=Infinity,first=Infinity;
        for (var f in frames) if (frames.hasOwnProperty(f) && frames[f].warning) {
            first=Math.min(first,Number(f));
            if (Number(f)>current) next=Math.min(next,Number(f));
        }
        if (!isFinite(first)) return _Translate("Keine auffälligen Messpunkte");
        comp.time=(isFinite(next)?next:first)*comp.frameDuration;
        pointIndex.text="1";
        read.onClick();
        worstPair.onClick();
        return diagnosticLabel.text;
    });
    function _LoadMeasurements(jumpToNearest) {
        changingMeasurement=true;
        try {
            measurementTimes.removeAll();
            measurementFrames=[];
            var target=AlignmentTarget(),frames=_ReviewFrames(target,ProjectAnalysis(target.layer));
            var duration=target.comp.frameDuration;
            for (var id in frames) if (frames.hasOwnProperty(id)) measurementFrames.push(Number(id));
            measurementFrames.sort(function(a,b){return a-b;});
            var nearest=-1,distance=Infinity;
            for (var n=0;n<measurementFrames.length;n++) {
                var frame=measurementFrames[n],seconds=frame*duration;
                var review=frames[frame];
                measurementTimes.add("item",(review.warning?"! ":"")+seconds.toFixed(3)+" s · #"+frame+
                    " · "+review.count+" × L/R · P95 "+review.p95.toFixed(2)+" px");
                measurementTimes.helpTip="! P95 > "+review.limit+" px";
                if (Math.abs(seconds-target.comp.time)<distance) {
                    distance=Math.abs(seconds-target.comp.time);
                    nearest=n;
                }
            }
            if (nearest>=0 && (jumpToNearest || distance<duration/3)) {
                measurementTimes.selection=nearest;
                if (distance>=duration/3) target.comp.time=measurementFrames[nearest]*duration;
                if (!graph || graph.target.layer.id!==target.layer.id || graph.key[0]!==target.comp.time-target.layer.startTime)
                    pointIndex.text="1";
            }
            _ShowPoint();
        } catch (error) {
            graph=null;
            diagnosticLabel.text=_Translate(String(error.message || error));
            diagnosticLabel.helpTip=diagnosticLabel.text;
            validationLabel.text="";
            _RefreshGraph();
        } finally { changingMeasurement=false; }
    }
    measurementTimes.onChange=_Run(function(){
        if (changingMeasurement || !measurementTimes.selection) return status.text;
        var target=AlignmentTarget();
        target.comp.time=measurementFrames[measurementTimes.selection.index]*target.comp.frameDuration;
        pointIndex.text="1";
        read.onClick();
        return _ShowPoint();
    });
    tabs.onChange=function(){
        if (tabs.selection===diagnostics) {
            _LoadMeasurements(true);
            if (graph) status.text=_ReadControls(true);
        }
    };
    function _Measurement() {
        var target=AlignmentTarget(), saved=ProjectAnalysis(target.layer);
        var time=target.comp.time-target.layer.startTime;
        var index=-1,q=null,tolerance=target.comp.frameDuration/3;
        if (saved && saved.quality) for (var i=0;i<saved.keys.length;i++) {
            if (Math.abs(saved.keys[i][0]-time)>tolerance) continue;
            index=i;
            q=saved.quality[i];
            break;
        }
        if (saved && saved.editedFrames) for (var n=0;n<saved.editedFrames.length;n++) {
            if (Math.abs(saved.editedFrames[n].time-time)>tolerance) continue;
            q=saved.editedFrames[n].quality;
            break;
        }
        if (q && q.references && q.references.length) {
            var key=[time];
            for (var j=1;j<=12;j++) key.push(target.property(j).valueAtTime(target.comp.time,true));
            return {target:target,saved:saved,index:index,q:q,key:key,w:target.layer.width,h:target.layer.height};
        }
        throw new Error("Einen analysierten Justagepunkt mit gespeicherten Referenzen wählen.");
    }
    function _ReferencePoints(g) {
        return g.q.references.map(function(r){return {leftX:r[0],target:r[1],x:r[2],y:r[3],manual:!!r[6]};});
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
            if (p.manual) _Rectangle(g,x-7,y-7,14,14,[0,0.8,1,1]);
            _Rectangle(g,x-4,y-4,8,8,[intensity,1-intensity,0.1,1]);
        }
        var selected=points[Number(pointIndex.text)-1];
        if (!selected) return;
        var lx=(selected.leftX+0.5)*w,ly=(selected.target*graph.w/graph.h+0.5)*h;
        var rx=(selected.x+0.5)*w,ry=(selected.y*graph.w/graph.h+0.5)*h;
        g.newPath();
        g.moveTo(lx,ly);
        g.lineTo(rx,ry);
        g.strokePath(g.newPen(g.PenType.SOLID_COLOR,[1,1,1,1],2));
        _Rectangle(g,lx-8,ly-8,16,16,[1,1,1,1]);
        _Rectangle(g,lx-6,ly-6,12,12,[1,0.15,0.15,1]);
        _Rectangle(g,rx-6,ry-6,12,12,[0,0,0,1]);
        _Rectangle(g,rx-4,ry-4,8,8,[0,1,1,1]);
    };
    map.addEventListener("mousedown",function(event) {
        if (!graph) return;
        corner=null;
        if (excludeArea.value) {
            corner=[event.clientX,event.clientY];
            return;
        }
        var best=Infinity, index=0;
        for (var i=0;i<graph.q.references.length;i++) {
            var r=graph.q.references[i];
            var dx=(r[0]+0.5)*map.size.width-event.clientX;
            var dy=(r[1]*graph.w/graph.h+0.5)*map.size.height-event.clientY;
            if (dx*dx+dy*dy<best) {best=dx*dx+dy*dy;index=i;}
        }
        pointIndex.text=String(index+1);
        pointIndex.onChange();
    });
    map.addEventListener("mouseup",function(event) {
        if (!corner || !excludeArea.value) return;
        var start=corner;
        corner=null;
        if (Math.abs(event.clientX-start[0])<3 || Math.abs(event.clientY-start[1])<3) return;
        var bounds=[Math.min(start[0],event.clientX),Math.max(start[0],event.clientX),
            Math.min(start[1],event.clientY),Math.max(start[1],event.clientY)];
        _Run(function(){return _EditPair("area",bounds);})();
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
        diagnosticLabel.text=g.q.references.length+" × L/R";
        var errors=_ReferencePoints(g).map(function(p){return Math.abs(VerticalError(p,g.key,g.w));});
        diagnosticLabel.text+=" | P95 "+Quantile(errors,0.95).toFixed(2)+" px";
        var v=g.q.validation;
        validationLabel.text=v && v.count ? _Translate("Kontrolle bei Analyse")+" · n = "+v.count+"   Ø "+v.before.toFixed(2)+" → "+v.after.toFixed(2)+" px"+
            (typeof v.p95==="number" ? "   P95 "+v.p95.toFixed(2)+" px" : "") : "—";
        _RefreshGraph();
        return "Koordinaten in Pixeln der Originalaugen.";
    }
    pointIndex.onChange=_Run(_ShowPoint);
    loadPoint.onClick=_Run(function(){
        _ShowPoint();
        return _EyePoints(true);
    });
    worstPair.onClick=_Run(function(){
        var g=_Measurement(),points=_ReferencePoints(g),worst=-1;
        for (var i=0;i<points.length;i++) {
            var error=Math.abs(VerticalError(points[i],g.key,g.w));
            if (error>worst) { worst=error; pointIndex.text=String(i+1); }
        }
        return _ShowPoint();
    });
    function _EyePoints(write) {
        var g=_Measurement(), stereo=g.target.layer.containingComp, time=g.target.comp.time;
        var index=Number(pointIndex.text)-1, r=g.q.references[index];
        if (!r) throw new Error("Gültiges Paar wählen.");
        var eyes=[stereo.layer("Left"),g.target.layer];
        var name="ECS3D Pair "+(r[5] || index+1);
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
    readOverlay.onClick=_Run(function () { return _EyePoints(false); });
    function _EditPair(action,bounds) {
        var g=_Measurement(), index=Number(pointIndex.text)-1;
        var refs=g.q.references;
        if (!graph || g.target.layer.id!==graph.target.layer.id || g.key[0]!==graph.key[0] || !refs[index])
            throw new Error("Paar erneut anzeigen.");
        // Preserve existing Point Control names when a row is removed.
        if (!g.q.nextPairId) g.q.nextPairId=refs.length+1;
        for (var n=0;n<refs.length;n++) if (!refs[n][5]) refs[n][5]=n+1;
        if (action==="area") {
            var kept=refs.filter(function(r){
                var x=(r[0]+0.5)*map.size.width,y=(r[1]*g.w/g.h+0.5)*map.size.height;
                return r[6] || x<bounds[0] || x>bounds[1] || y<bounds[2] || y>bounds[3];
            });
            if (kept.length===refs.length) return _ShowPoint();
            if (kept.length<10) throw new Error(_Translate("Mindestens zehn Paare behalten"));
            g.q.references=refs=kept;
            index=0;
        } else if (action==="delete") {
            if (refs.length<=10) throw new Error(_Translate("Mindestens zehn Paare behalten"));
            refs.splice(index,1);
            index=Math.min(index,refs.length-1);
        } else {
            var r=[];
            for (var i=0;i<4;i++) {
                var limit=i%2 ? g.h : g.w;
                r[i]=(_Bound(coordinatesFields[i],limit)-limit/2)/g.w;
            }
            for (var k=0;k<refs.length;k++) {
                if (action==="update" && k===index) continue;
                if (r.slice(0,4).every(function(value,j){return Math.abs(value-refs[k][j])*g.w<0.001;})) {
                    pointIndex.text=String(k+1);
                    return _ShowPoint();
                }
            }
            if (action==="add") index=refs.length;
            r[5]=refs[index] ? refs[index][5] : g.q.nextPairId++;
            r[6]=true;
            refs[index]=r;
        }
        var total=0;
        for (var j=0;j<refs.length;j++) {
            var p=refs[j];
            p[4]=VerticalError({x:p[2],y:p[3],target:p[1]},g.key,g.w);
            total+=Math.abs(p[4]);
        }
        g.q.afterPx=total/refs.length;
        g.q.p95Px=Quantile(refs.map(function(p){return Math.abs(p[4]);}),0.95);
        g.q.pairs=refs.length;
        g.q.manualReferences=true;
        g.q.depth=DepthAt(_ReferencePoints(g),g.key,g.w,g.saved.depthOptions,false,null,0,[0.5,0]);
        ProjectAnalysis(g.target.layer,g.saved);
        _ShowAnalysis(g.saved);
        pointIndex.text=String(index+1);
        _LoadMeasurements(false);
        return diagnosticLabel.text;
    }
    updatePoint.onClick=_Run(function(){return _EditPair("update");});
    addPair.onClick=_Run(function(){return _EditPair("add");});
    deletePair.onClick=_Run(function(){return _EditPair("delete");});
    refit.onClick=_Run(function () {
        var g=_Measurement(),ids=[];
        for (var i=1;i<=5;i++) if (checks[i-1].value) ids.push(i);
        if (!ids.length) throw new Error("Geometrieparameter markieren.");
        var fit=FitStereo(_ReferencePoints(g),g.w,ids.join(","),g.key);
        _WritePoint(ids.join(","),fit.key);
        var update={keys:[fit.key],automaticIds:[ids],fps:g.saved.fps};
        RememberAutomaticValues(update,g.saved,false);
        g.saved.automaticCurves=update.automaticCurves;
        if (g.index>=0) {
            for (var j=0;j<ids.length;j++) g.saved.keys[g.index][ids[j]]=fit.key[ids[j]];
        }
        g.q.depth=DepthAt(_ReferencePoints(g),fit.key,g.w,g.saved.depthOptions,false,null,0,[0.5,0]);
        g.q.refit={before:fit.beforePx,after:fit.afterPx};
        g.q.afterPx=MeanError(_ReferencePoints(g),fit.key,g.w);
        g.q.p95Px=HeightStats(_ReferencePoints(g),fit.key,g.w).p95;
        for (var n=0;n<g.q.references.length;n++) {
            var ref=g.q.references[n];
            ref[4]=VerticalError({x:ref[2],y:ref[3],target:ref[1]},fit.key,g.w);
        }
        ProjectAnalysis(g.target.layer,g.saved);
        _ShowAnalysis(g.saved);
        _ShowPoint();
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
    validateGeometry.value=true;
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
    var panelGoals=goalControls(geometry,{});
    var joint=geometry.add("checkbox",undefined,"Keyframes gemeinsam optimieren");
    joint.value=true;
    var geometrySmooth=_Input(geometry.add("group"),"Geometrie glätten (Sekunden)",0);
    var localMatch = analysis.add("checkbox", undefined, "Lokalen Stereoabgleich anwenden");
    localMatch.value = false;
    var nativeMatch = analysis.add("checkbox", undefined, "ECS3D Local Match Native (Windows x64)");
    nativeMatch.helpTip = "µGulp → installNative → Effect → Scan for Effect Helpers";
    nativeMatch.enabled = false;
    localMatch.onClick = function () { nativeMatch.enabled = localMatch.value; };
    function selectedLocalMatch() {
        if (!localMatch.value) return false;
        return nativeMatch.value ? "native" : "wasm";
    }
    localMatch.helpTip = "Ergänzt ECS3D Local Match im Analysebereich. Vorhandene Korrekturen bleiben erhalten.";
    var analyze = analysis.add("button", undefined, "Arbeitsbereich analysieren und Keyframes setzen");
    analyze.helpTip = "Bildpaare suchen, Ausreißer entfernen, Geometrie evolutionär optimieren und Keyframes setzen.";
    var source = analysis.add("statictext", undefined, "Keine Projektanalyse");
    var names = ["Rotation (°)", "Höhe (px)", "Maßstab", "Perspektive X", "Perspektive Y", "Konvergenz (px)",
        "Rot Faktor", "Grün Faktor", "Blau Faktor", "Rot Offset", "Grün Offset", "Blau Offset"];
    var checks = [], fields = [], sliders = [], centers = [];
    var spans = [2, 25, 0.05, 0.05, 0.05, 100, 0.2, 0.2, 0.2, 0.1, 0.1, 0.1];
    // Match ECS3D Align. Keep the original sensitivity near the centre.
    var geometryLimits = [[-180,180],[-8192,8192],[0.1,4],[-0.5,0.5],[-0.5,0.5],[-8192,8192]];
    function _SliderValue(index, position) {
        var center = centers[index], limits = geometryLimits[index];
        if (!limits) return center + position * spans[index];
        var edge = position < 0 ? limits[0] : limits[1];
        var distance = Math.abs(edge - center);
        var fine = Math.min(distance, spans[index]);
        var travel = Math.abs(position);
        // The outer travel reaches the effect limit in either direction.
        var delta = fine * travel + (distance - fine) * Math.pow(travel, 5);
        return center + (position < 0 ? -delta : delta);
    }
    var displayedFrame = null, displayedComp = null;
    // Use a nonnegative widget range and map its midpoint to zero displacement.
    var sliderCenter = 1000;
    var lastPositions = [], fineDrag = [];
    function _SelectedRange(comp) {
        var index=scope.selection.index;
        if (index===1) return [_Number(from.text),_Number(to.text)];
        if (index===2) return [0,comp.duration];
        return [comp.workAreaStart,comp.workAreaStart+comp.workAreaDuration];
    }
    function _RangeEdit(id,delta) {
        if (job) throw Error("Analysis running.");
        var target=AlignmentTarget(), comp=target.comp, range=_SelectedRange(comp);
        var record={fps:1/comp.frameDuration,color:true,keys:[],bounds:geometryLimits[id-1]};
        function add(time,value) {
            var key=[time,0,0,0,0,0,0,0,0,0,0,0,0];
            key[id]=value;
            record.keys.push(key);
        }
        var restore=delta===null;
        if (restore) {
            var curve=AutomaticCurves(ProjectAnalysis(target.layer))[id];
            if (!curve || !curve.length) throw Error("No saved automatic convergence.");
            for (var i=0;i<curve.length;i++) add(curve[i][0],curve[i][1]);
            record.region=[curve[0][0],curve[curve.length-1][0]+comp.frameDuration];
        } else {
            if (!delta) return "Δ 0";
            add(0,delta);
        }
        ApplyAlignment(record,"custom",range[0],range[1],String(id),restore?"replace":"offset");
        read.onClick();
        _RevealKeys();
        var message=restore ? restoreRange.text : "Δ "+delta;
        if (id<=6 && autoCrop.value) {
            try { message+=" · "+_CropSelection(false); }
            catch(error) { message+=" · "+error; }
        }
        return message;
    }
    function _Bind(_index) {
        var slider = sliders[_index], field = fields[_index];
        var drag=null;
        var pressedAlt=false,pressedCtrl=false;
        slider.addEventListener("mousedown",function(event){
            var keys=ScriptUI.environment.keyboardState;
            pressedAlt=event.altKey || keys.altKey;
            pressedCtrl=event.ctrlKey || keys.ctrlKey;
        });
        lastPositions[_index] = 0;
        function _UpdateSlider() {
            var active = app.project.activeItem;
            if (active.id !== displayedComp || Math.round(active.time/active.frameDuration) !== displayedFrame) {
                var offset = slider.value;
                read.onClick();
                slider.value = offset;
            }
            var keys=ScriptUI.environment.keyboardState;
            if (!drag) drag={range:pressedAlt || keys.altKey || (_index===5 && shiftConvergence.value),
                fine:pressedCtrl || keys.ctrlKey,
                start:_Number(field.text),comp:active.id,time:active.time};
            if (keys.altKey) drag.range=true;
            if (keys.ctrlKey) drag.fine=true;
            var position = (slider.value-sliderCenter)/sliderCenter;
            var previous = lastPositions[_index];
            var fine = fineControl.value || drag.fine || keys.ctrlKey;
            if (position===previous) return status.text;
            var value = _SliderValue(_index,position);
            if (fine) {
                // Use a constant fine step even near the steep ends of the slider.
                value = _Number(field.text)+(position-previous)*spans[_index]/10;
                fineDrag[_index] = true;
            } else if (fineDrag[_index]) {
                value = _Number(field.text)+(value-_SliderValue(_index,previous));
            }
            var limits = geometryLimits[_index];
            if (limits) value = Clamp(value,limits[0],limits[1]);
            lastPositions[_index] = position;
            field.text = String(Number(value.toFixed(6)));
            if (drag.range) return "Δ "+Number((value-drag.start).toFixed(6));
            checks[_index].value = true;
            // Wait for the final modifier state before committing a convergence key.
            if (_index===5) return field.text+" px";
            return _ApplyControl();
        }
        function _ApplyControl() {
            if (!direct.value) return "Vorschau aus. Justagepunkt mit der Schaltfläche setzen.";
            return _WritePoint(String(_index + 1));
        }
        slider.onChanging = _Run(_UpdateSlider);
        slider.onChange = _Run(function () {
            var message = _UpdateSlider();
            var finished=drag;
            drag=null;
            pressedAlt=pressedCtrl=false;
            if (finished.range) {
                try {
                    var active=app.project.activeItem;
                    if (active.id!==finished.comp || active.time!==finished.time) throw Error("Playhead changed.");
                    var delta=Number((_Number(field.text)-finished.start).toFixed(6));
                    return delta ? _RangeEdit(_index+1,delta) : status.text;
                } finally { read.onClick(); }
            }
            if (_index===5 && _Number(field.text)!==finished.start) message=_ApplyControl();
            if (fineDrag[_index]) {
                centers[_index] = _Number(field.text);
                lastPositions[_index] = 0;
                fineDrag[_index] = false;
                slider.value = sliderCenter;
            }
            return message;
        });
        field.onChange = _Run(function () {
            var value = _Number(field.text);
            if (_index===5 && shiftConvergence.value) {
                var target=AlignmentTarget();
                var current=target.property(6).valueAtTime(target.comp.time,true);
                try { return _RangeEdit(6,value-current); }
                finally { read.onClick(); }
            }
            centers[_index] = value;
            lastPositions[_index] = 0;
            fineDrag[_index] = false;
            slider.value = sliderCenter;
            checks[_index].value = true;
            return _ApplyControl();
        });
    }
    var shiftConvergence=depthTab.add("checkbox",undefined,"Konvergenzkurve im gewählten Bereich verschieben");
    shiftConvergence.value=true;
    for (var i = 0; i < names.length; i++) {
        var row = (i === 5 ? depthTab : i < 5 ? geometry : color).add("group");
        var check = row.add("checkbox", undefined, names[i]);
        check.preferredSize.width = 155;
        check.value = true;
        checks.push(check);
        var slider = row.add("slider", undefined, sliderCenter, 0, 2 * sliderCenter, {name:"adjust"+i});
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
    var geometryKey = geometry.add("button", undefined, "Geometrie am Abspielkopf automatisch justieren");
    geometryKey.onClick = function () { _StartAnalysis(true); };
    var restoreConvergence = depthTab.add("button", undefined, "Automatische Konvergenz wiederherstellen");
    var autoRange=depthTab.add("button",undefined,"Konvergenz im Arbeitsbereich neu berechnen");
    autoRange.onClick=function () {
        if (job) return;
        if (depthMode.selection.index===0) depthMode.selection=1;
        checks[5].value=true;
        _StartAnalysis(false,true);
    };
    var restoreRange=depthTab.add("button",undefined,"Automatische Konvergenz im Bereich wiederherstellen");
    restoreRange.onClick=_Run(function(){return _RangeEdit(6,null);});
    var offsetRow=depthTab.add("group");
    var convergenceOffset=_Input(offsetRow,"Δ px",0);
    var shiftRange=offsetRow.add("button",undefined,"Bereich verschieben");
    shiftRange.onClick=_Run(function(){return _RangeEdit(6,_Number(convergenceOffset.text));});
    restoreConvergence.onClick = _Run(function () {
        checks[5].value = true;
        return _RestoreAutomatic(6,6);
    });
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
                var lens=effects.addProperty("Optics Compensation");
                added.push(lens);
                lens.name="ECS3D Lens";
                // Start neutral. The camera FOV and optical centre are eye-specific.
                lens.property(1).setValue(0);
                lens.property(2).setValue(1);
                lens.moveTo(1);
            }
        } catch (error) {
            while (added.length) added.pop().remove();
            throw error;
        } finally { app.endUndoGroup(); }
        return stereo.name+" · "+_Translate("ECS3D Lens auf Left und Right getrennt einstellen und neu analysieren. Bei bereits entzerrtem Material den Bildwinkel auf 0 lassen.");
    });
    var autoCrop = geometry.add("checkbox",undefined,"Bildränder nach Analyse und Wiederherstellung beschneiden");
    autoCrop.value=true;
    var dynamicCrop=geometry.add("checkbox",undefined,"Dynamischer Bildbeschnitt");
    var cropButton = geometry.add("button",undefined,"Gemeinsamen Bildbeschnitt berechnen");
    cropButton.onClick=_Run(function () { return _CropSelection(false); });
    function _CropSelection(oneFrame) {
        var target=AlignmentTarget(), comp=target.comp, range=_SelectedRange(comp);
        var start=range[0], end=range[1];
        if (oneFrame) {
            start=comp.time;
            end=start+comp.frameDuration;
        }
        return "Zoom max. "+CropStereo(target,start,end,dynamicCrop.value).toFixed(2)+" %";
    }
    var restoreColor = color.add("button", undefined, "Automatische Farbe wiederherstellen");
    var editMask=color.add("button",undefined,"Freie Maske für lokalen Abgleich bearbeiten");
    editMask.onClick=_Run(function () {
        var target=AlignmentTarget(), stereo=target.layer.containingComp, time=target.comp.time;
        var layer=null;
        for (var i=1;i<=stereo.numLayers;i++) {
            var candidate=stereo.layer(i);
            if (candidate.adjustmentLayer && candidate.enabled && candidate.inPoint<=time && time<candidate.outPoint &&
                ExistingLocalMatch(candidate)) {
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
    var fineControl = panel.add("checkbox", undefined, "Feinjustage (Strg)");
    var direct = panel.add("checkbox", undefined, "Live-Justage (Keyframe beim Ändern setzen)");
    direct.value = true;
    var single = panel.add("checkbox", undefined, "Nur dieses Einzelbild korrigieren");
    var manual = panel.add("button", undefined, "Markierte Werte als Justagepunkt setzen");
    var expandable=[area,setupRow,curvesButton,follow,navigation,tabs,fineControl,direct,single,manual];
    var sizes=expandable.map(function(widget){return widget.maximumSize;});
    compact.onClick=function () {
        for (var i=0;i<expandable.length;i++) {
            expandable[i].visible=!compact.value;
            expandable[i].maximumSize=compact.value ? [0,0] : sizes[i];
        }
        panel.layout.layout(true);
    };
    var compactLayout=compact.onClick;
    compact.onClick=function(){
        compactLayout();
        try { app.settings.saveSetting("ECS3D","compact",compact.value?"1":"0"); } catch (ignored) {}
    };
    try { compact.value=app.settings.getSetting("ECS3D","compact")==="1"; } catch (ignored) {}
    var replace = analysis.add("checkbox", undefined, "Vorhandene Schlüssel im Bereich ersetzen");
    replace.value = false;
    var protectManual=analysis.add("checkbox",undefined,"Manuelle Keyframes beim Ersetzen schützen");
    var apply = analysis.add("button", undefined, "Gespeicherte Analyse im Bereich anwenden");
    var load = analysis.add("button", undefined, "Externe Analyse importieren …");
    apply.enabled = false;
    var showKeys = analysis.add("button", undefined, "Keyframes in Vorschau markieren");
    var keyInfo = analysis.add("statictext", undefined, "", {multiline:true});
    keyInfo.preferredSize = [410, 38];
    function _KeyInfo(target,saved) {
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
            var curves=AutomaticCurves(saved===undefined ? ProjectAnalysis(target.layer) : saved), changed=false, known=false;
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
        var review=_ReviewFrames(target,ProjectAnalysis(target.layer));
        function label(frame) {
            return "ECS3D ◆ "+frame+(review[frame] && review[frame].warning ? " ! P95" : "");
        }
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
                var comment=markers.keyValue(i).comment,plain="ECS3D ◆ "+frame;
                if ((comment===plain || comment===plain+" ! P95") && (!wanted[frame] || comment!==label(frame)))
                    markers.removeKey(i);
                else occupied[frame]=true;
            }
            for (i=0;i<frames.length;i++) {
                frame = frames[i];
                if (frame>=first && frame<end && !occupied[frame])
                    markers.setValueAtTime(frame*step,new MarkerValue(label(frame)));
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
        if (saved && saved.quality) {
            var flagged=saved.quality.filter(function(q){
                return q.depth && (q.depth.edge || q.depth.exceeded) || q.p95Px>2;
            }).length;
            qualityButton.text=_Translate("Qualitätsbericht")+" · ! "+flagged+" / "+saved.quality.length;
        }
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
    var progressWindow = null;
    function _OpenProgress() {
        var win = new Window("palette", "ECS3D");
        win.orientation = "column";
        win.alignChildren = "fill";
        var label = win.add("statictext", undefined, "", {multiline:true});
        label.preferredSize = [400, 48];
        var counter = win.add("statictext", undefined, "0 %");
        counter.characters = 32;
        var meter = win.add("progressbar", undefined, 0, 100);
        var stop = win.add("button", undefined, cancel.text);
        stop.onClick = function () { if (job) cancel.onClick(); };
        win.onClose = function () {
            if (progressWindow && progressWindow.win === win) {
                progressWindow = null;
                if (job) cancel.onClick();
            }
            return true;
        };
        progressWindow = {win:win, label:label, counter:counter, meter:meter};
        win.show();
    }
    function _Busy(active) {
        monitorRow.enabled=!active;
        compare.enabled = outputButton.enabled = curvesButton.enabled = previewRow.enabled = navigation.enabled = area.enabled = tabs.enabled = setupRow.enabled = manual.enabled = !active;
        direct.enabled = single.enabled = !active;
        quick.enabled = !active;
        batchButton.enabled = !active;
        cancel.enabled = active;
        if (active) {
            bar.value = 0;
            try { _OpenProgress(); }
            catch (error) { progressWindow = null; }
        } else if (progressWindow) {
            var win = progressWindow.win;
            progressWindow = null;
            win.close();
        }
    }
    function _Finish(message, success) {
        if (timer !== null) app.cancelTask(timer);
        timer = null;
        if (callback) delete $.global[callback];
        var finished=job;
        job = null;
        if (finished && finished.tracking) {
            try {
                var state=app.run("track.status",{});
                if (state.running && state.tracker && state.tracker.uid===finished.tracking.uid)
                    app.run("track.stop",{});
            } catch (error) { message+=" · "+String(error); }
        }
        _Busy(false);
        if (finished && finished.finish) finished.finish(success);
        bar.value = success ? 100 : 0;
        status.text = message;
    }
    function _Summary(result, count, single) {
        _ShowAnalysis(single ? ProjectAnalysis(AlignmentTarget().layer) : result);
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
            if (!single && autoCrop.value) CropStereo(current,current.layer.startTime+result.region[0],current.layer.startTime+result.region[1],dynamicCrop.value);
            _RevealKeys();
        }
        catch (error) { return count+" Kurven geändert. Anzeige fehlgeschlagen: "+error; }
        if (!count && !replace.value)
            return "Keine Kurve geändert. Vorhandene Keyframes sind geschützt.\nZum Neuberechnen „Vorhandene Schlüssel im Bereich ersetzen“ aktivieren.";
        var engine=result.quality[n-1].engine || "JSX";
        if (result.quality.some(function(q){return q.engine && q.engine!==engine;})) engine="WASM / JSX";
        status.helpTip=result.fallback || engine;
        return engine+(result.fallback ? " (Fallback)" : "")+" · "+n+" Messungen, "+count+" Kurven geändert.\nEvolution: "+
            generations+" Generationen, Ø Höhenfehler "+(before/n).toFixed(2)+" → "+(after/n).toFixed(2)+" px";
    }
    quick.onClick=function(){
        if (job) return;
        try {
            var dialog=new Window("dialog",quick.text);
            dialog.alignChildren="fill";
            dialog.add("statictext",undefined,_Translate("Neue Komposition aus beiden vollständigen Videos"));
            var inputs=[], offset=0;
            try {
                var source=AlignmentTarget().layer.containingComp;
                var left=source.layer("Left"), right=source.layer("Right");
                offset=PairOffset(left,right,1/source.frameDuration);
                inputs=[FractionalEye(left).source,FractionalEye(right).source];
            } catch (ignored) {}
            function picker(index,title){
                var row=dialog.add("group");
                var button=row.add("button",undefined,_Translate(title)+" …");
                var label=row.add("statictext",undefined,inputs[index]?inputs[index].name:"—");
                label.characters=32;
                button.onClick=function(){
                    var file=File.openDialog(_Translate(title));
                    if (!file) return;
                    inputs[index]={fileToImport:file};
                    label.text=file.name;
                    offset=0;
                    sync.value=true;
                };
            }
            picker(0,"Video links");
            picker(1,"Video rechts");
            function option(title,value){
                var box=dialog.add("checkbox",undefined,_Translate(title));
                box.value=value;
                return box;
            }
            var sync=option("Automatisch synchronisieren",!inputs.length);
            var assistantOptics=opticsModel;
            var delivery=deliveryControls(dialog);
            var subframe=option("Subframe-Synchronisation (Bildmischung)",fractional.value);
            var convergence=convergenceControls(dialog);
            var color=option("Farben angleichen",true);
            var crop=option("Beide Bilder einpassen",true);
            var steady=option("Beide Augen gemeinsam stabilisieren",false);
            var lens=option("Weitwinkel entzerren",false);
            var fields=dialog.add("group");
            var strength=_Input(fields,_Translate("Weitwinkel (%)"),lensStrength.text);
            var other=_Input(fields,_Translate("Rechts (%) – leer = links"),rightStrength.text);
            fields.enabled=false;
            lens.onClick=function(){fields.enabled=lens.value;};
            var aspect=dialog.add("dropdownlist",undefined,["Original","1.85:1","2.35:1","2.39:1"]);
            aspect.selection=format.selection.index;
            var profiles=dialog.add("group");
            var profile=_Input(profiles,_Translate("Profil"),profileName.text || "Default");
            profile.characters=14;
            function assistantKey(){
                var name=profile.text.replace(/^\s+|\s+$/g,"");
                if (!name) throw Error(_Translate("Profil"));
                return "assistant."+encodeURIComponent(name);
            }
            profiles.add("button",undefined,_Translate("Profil speichern")).onClick=function(){
                try {
                    var settings={optics:assistantOptics,sync:sync.value,delivery:delivery.read(),subframe:subframe.value,color:color.value,
                        crop:crop.value,steady:steady.value,lens:lens.value,left:strength.text,
                        right:other.text,aspect:aspect.selection.index,convergence:convergence()};
                    app.settings.saveSetting("ECS3D",assistantKey(),JSON.stringify(settings));
                    app.settings.saveSetting("ECS3D","lastAssistant",profile.text);
                } catch(error) {alert(String(error));}
            };
            profiles.add("button",undefined,_Translate("Profil laden")).onClick=function(){
                try {
                    var saved=JSON.parse(app.settings.getSetting("ECS3D",assistantKey()));
                    sync.value=saved.sync;
                    assistantOptics=saved.optics || [[0,0,0,0],[0,0,0,0]];
                    delivery.load(saved.delivery);
                    subframe.value=saved.subframe;
                    color.value=saved.color;
                    crop.value=saved.crop;
                    steady.value=saved.steady;
                    lens.value=saved.lens;
                    strength.text=saved.left;
                    other.text=saved.right;
                    fields.enabled=lens.value;
                    aspect.selection=saved.aspect;
                    convergence.restore(saved.convergence);
                    app.settings.saveSetting("ECS3D","lastAssistant",profile.text);
                } catch(error) {alert(String(error));}
            };
            if (app.settings.haveSetting("ECS3D","lastAssistant"))
                profile.text=app.settings.getSetting("ECS3D","lastAssistant");
            var buttons=dialog.add("group");
            buttons.add("button",undefined,_Translate("Abbrechen"),{name:"cancel"}).onClick=function(){dialog.close(0);};
            buttons.add("button",undefined,_Translate("Starten"),{name:"ok"}).onClick=function(){
                try {
                    if (!inputs[0] || !inputs[1]) throw Error(_Translate("Beide Videos auswählen."));
                    var a=lens.value?_Bound(strength,95):0;
                    var b=lens.value && /\S/.test(other.text)?_Bound(other,95):a;
                    if (lens.value && !(a || b || assistantOptics.some(function(row){return row[2] || row[3];}))) throw Error(_Translate("Entzerrung größer als 0 einstellen."));
                    var settings={inputs:inputs,delivery:delivery.read(),subframe:subframe.value,convergence:convergence(),offset:offset,sync:sync.value,color:color.value,crop:crop.value,
                        steady:steady.value,optics:lens.value?assistantOptics:null,lens:[a,b],aspect:aspect.selection.index};
                    dialog.close(1);
                    try { startQuick(settings); }
                    catch (error) { _Finish(String(error),false); }
                } catch (error) { alert(String(error)); }
            };
            dialog.show();
        } catch (error) { status.text=String(error); }
    };
    function startQuick(options){
        job=createQuickJob(options);
        beginQueue();
    }
    function createQuickJob(options){
        var depth=_DepthOptions(), analysisJob, preview, pair, stage=0, output={};
        var report={sync:null,zoom:null};
        var savedOptics=opticsModel;
        var useLens=options.lens[0] || options.lens[1] || (options.optics && options.optics.some(function(row){return row[2] || row[3];}));
        var savedLens=[lensStrength.text,rightStrength.text], savedFormat=format.selection.index;
        var savedStabilize=stabilize.value;
        depth.mode=1;
        depth.offset=0;
        if (options.convergence) {
            depth.weights=null;
            ["mode","front","back","weight","smooth","x","y","offset","joint","window","goal","weights"].forEach(function(name){
                if (options.convergence[name]!==undefined) depth[name]=options.convergence[name];
            });
        }
        depth.validateGeometry=true;
        depth.adaptive=options.adaptive!==false;
        function importEye(input){
            return input.fileToImport?app.project.importFile(new ImportOptions(input.fileToImport)):input;
        }
        function prepare(){
            var left=importEye(options.inputs[0]), right=importEye(options.inputs[1]);
            var offset=options.offset;
            if (options.delivery && options.delivery.fields) {
                left=SeparateFields(left,options.delivery.fields);
                right=SeparateFields(right,options.delivery.fields);
                offset*=2;
            }
            if (options.sync) {
                var probe=CreateStereoPair(left,right,Math.round(offset));
                try {
                    probe.time=probe.duration/2;
                    _ShowPair(probe,offset);
                    report.sync=_CompareSources(false,!!options.subframe);
                    offset=_SyncSources().offset;
                } finally { probe.remove(); }
            }
            var events=[];
            var curve=options.delivery && options.delivery.drift ? ClockCurve(left,right,offset,events) : [];
            if (options.delivery && options.delivery.drift) depth.clock={curve:curve,events:events};
            report.frameEvents=events;
            report.clock=curve;
            pair=CreateStereoPair(left,right,offset,options.delivery && options.delivery.motion,curve);
            if (curve.length) offset=PairOffset(pair.layer("Left"),pair.layer("Right"),left.frameRate);
            report.offset=offset;
            _ShowPair(pair,offset);
            view.selection=0;
            swap.value=false;
            if (useLens) {
                opticsModel=options.optics || [[0,0,0,0],[0,0,0,0]];
                lensStrength.text=String(options.lens[0]);
                rightStrength.text=String(options.lens[1]);
                format.selection=options.aspect;
                _RectifiedPair();
                pair=AlignmentTarget().layer.containingComp;
            } else _Preview();
            preview=app.project.activeItem;
            analysisJob=StartStereoAnalysis(options.interval || 5,options.color?"1,2,3,4,5,6,7,8,9,10,11,12":"1,2,3,4,5,6",true,depth,false,null);
        }
        function step(){
            if (stage===0) {
                stage++;
                return {percent:0,label:_Translate(options.sync?"Automatisch synchronisieren":"Automatische Geometrie und Konvergenz")};
            }
            if (stage===1) {
                prepare();
                stage++;
                return {percent:2,label:_Translate("Automatische Geometrie und Konvergenz")};
            }
            if (stage===2) {
                var state=analysisJob.step();
                if (!state.done) return {percent:2+Math.round(state.percent*0.86),label:state.label};
                preview.openInViewer();
                ShowStereoCurves();
                if (options.crop) report.zoom=CropStereo(AlignmentTarget(),0,pair.duration,!!options.dynamicCrop);
                report.measurements=state.result.quality.map(function(q,i){
                    return {time:state.result.keys[i][0],before:q.beforePx,after:q.afterPx,front:q.depth.front,back:q.depth.back,pairs:q.pairs,p95:q.p95Px,engine:q.engine,
                        regions:q.depth.regions,validation:q.validation,depthExceeded:q.depth.exceeded,edgeConflict:q.depth.edge};
                });
                read.onClick();
                _RevealKeys();
                stage++;
                return {percent:90,label:options.steady?trackCamera.text:preview.name};
            }
            if (stage===3 && (options.steady || (options.aspect && !useLens))) {
                lensStrength.text="0";
                rightStrength.text="";
                format.selection=useLens?0:options.aspect;
                stabilize.value=options.steady;
                preview.openInViewer();
                prepareCinema(output);
                stage++;
                if (options.steady) {
                    chooseCameraPoints();
                    job.tracking=startTracking(options.blocking);
                    return {percent:0,label:trackCamera.text,count:"0 / "+job.tracking.frames};
                }
            }
            if (options.steady) {
                var progress=pollTracking();
                if (progress) return progress;
            }
            var original=output.preview || preview;
            var stereo=deliveryComp(output.preview?original.layer(1).source:pair,options.delivery);
            var result=deliveryComp(original,options.delivery);
            result.openInViewer();
            result.time=result.workAreaStart;
            return {done:true,quickResult:result.name,anaglyph:result,sbs:stereo,report:report};
        }
        return {step:step,finish:function(success){
            opticsModel=savedOptics;
            lensStrength.text=savedLens[0];
            rightStrength.text=savedLens[1];
            format.selection=savedFormat;
            stabilize.value=savedStabilize;
            if (!success && preview) preview.openInViewer();
        }};
    }
    var batchFormats=["original","1.85","2.35","2.39"];
    function deliveryControls(parent){
        var saved={scale:100,fps:0,speed:100,motion:motionSync.value,drift:false,fields:""};
        var button=parent.add("button",undefined,"");
        function refresh(){
            button.text=_Translate("Zeit und Ausgabe")+" · "+saved.scale+" % · "+
                (saved.fps || "Auto")+" fps · "+saved.speed+" %"+(saved.fields?" · "+saved.fields:"");
        }
        button.onClick=function(){
            var dialog=new Window("dialog",_Translate("Zeit und Ausgabe"));
            dialog.alignChildren=["fill","top"];
            var fields=dialog.add("dropdownlist",undefined,["Progressive","Interlaced · TFF","Interlaced · BFF"]);
            fields.selection=saved.fields==="TFF"?1:saved.fields==="BFF"?2:0;
            var drift=dialog.add("checkbox",undefined,_Translate("Kameradrift ausgleichen (experimentell)"));
            drift.value=saved.drift;
            var motion=dialog.add("checkbox",undefined,"Pixel Motion (subframe / FPS)");
            motion.value=saved.motion;
            var scale=_Input(dialog.add("group"),_Translate("Größe (%)"),saved.scale);
            var fps=_Input(dialog.add("group"),"FPS (0 = auto)",saved.fps);
            var speed=_Input(dialog.add("group"),_Translate("Tempo (%)"),saved.speed);
            var actions=dialog.add("group");
            var ok=actions.add("button",undefined,"OK");
            actions.add("button",undefined,_Translate("Abbrechen"),{name:"cancel"});
            ok.onClick=function(){
                try {
                    var size=_Number(scale.text), rate=_Number(fps.text), tempo=_Number(speed.text);
                    if (!(size>=1 && size<=800 && (rate===0 || rate>=1 && rate<=120) && tempo>=1 && tempo<=1000))
                        throw Error("Scale 1–800 %, FPS 0 / 1–120, speed 1–1000 %");
                    saved={scale:size,fps:rate,speed:tempo,motion:motion.value,drift:drift.value,
                        fields:["","TFF","BFF"][fields.selection.index]};
                    refresh();
                    dialog.close(1);
                } catch(error){alert(String(error));}
            };
            dialog.show();
        };
        refresh();
        return {load:function(value){
            if (!value) return;
            saved={scale:value.scale || 100,fps:value.fps || 0,speed:value.speed || 100,
                motion:!!value.motion,drift:!!value.drift,fields:value.fields || ""};
            refresh();
        },read:function(){return saved;}};
    }
    function deliveryComp(source,settings){
        if (!settings || settings.scale===100 && !settings.fps && settings.speed===100) return source;
        var fps=settings.fps || source.frameRate, rate=settings.speed/100;
        var frames=Math.max(1,Math.ceil(source.duration*fps/rate-0.000001));
        var width=2*Math.max(1,Math.round(source.width*settings.scale/200));
        var height=2*Math.max(1,Math.round(source.height*settings.scale/200));
        var comp=app.project.items.addComp(source.name+" · Output",width,height,source.pixelAspect,frames/fps,fps);
        var layer=comp.layers.add(source);
        layer.property("ADBE Transform Group").property("ADBE Scale").setValue([100*width/source.width,100*height/source.height]);
        if (settings.motion && (rate!==1 || fps!==source.frameRate)) remapMotion(comp,layer,0,rate);
        else layer.stretch=100/rate;
        return comp;
    }
    function batchOptions(item){
        return {inputs:[{fileToImport:new File(item.left)},{fileToImport:new File(item.right)}],
            offset:item.offset==="auto"?0:item.offset,sync:item.offset==="auto",color:item.color,
            optics:item.optics,delivery:item.delivery,crop:true,subframe:!!item.subframe,convergence:item.convergence,steady:item.steady,lens:item.lens,aspect:batchFormats.indexOf(item.format),
            interval:item.interval,adaptive:item.adaptive,dynamicCrop:item.dynamicCrop};
    }
    function queueVideo(result,viewName,path,bitrate){
        return app.run("renderQueue.add",{comp:result[viewName].name,format:"h264",output:path,
            timeSpan:"comp",audio:"auto",bitrate:bitrate}).id;
    }
    function writeQueueFile(path,value){
        var file=new File(path);
        if (file.exists) throw Error(path+" – "+_Translate("Bereits vorhanden"));
        file.encoding="UTF-8";
        if (!file.open("w")) throw Error(path);
        try { if (file.write(JSON.stringify(value,null,2))===false) throw Error(path); }
        finally { file.close(); }
    }
    function requireEmptyQueue(){
        var state=app.run("renderQueue.list",{});
        if (state.rendering || state.items.length) throw Error(_Translate("Renderliste zuerst leeren."));
    }
    function startBatch(config){
        var index=0;
        function nextPair(){
            var item=config.jobs[index],folder=new Folder(config.output+"/"+item.name);
            if (folder.exists) throw Error(folder.fsName+" – "+_Translate("Bereits vorhanden"));
            folder.create();
            if (!folder.exists) throw Error(folder.fsName+" – "+_Translate("Ausgabeordner prüfen"));
            var prefix=folder.fsName+"/", result=null, video=0;
            var work=createQuickJob(batchOptions(item)), analyzeStep=work.step, finishPair=work.finish;
            work.finish=function(success){
                if (work.renderId){
                    var queue=app.run("renderQueue.list",{});
                    if (queue.items.length===1 && queue.items[0].id===work.renderId){
                        if (queue.rendering) app.run("renderQueue.stop",{});
                        else app.run("renderQueue.remove",{index:1});
                    }
                }
                finishPair(success);
            };
            work.step=function(){
                var title=(index+1)+" / "+config.jobs.length+" · "+item.name+" · ";
                if (!result){
                    var state=analyzeStep();
                    if (!state.done){state.label=title+state.label;return state;}
                    result=state;
                    if (config.project) app.run("file.saveCopy",{path:prefix+item.name+".ecproj"});
                }
                if (work.renderId){
                    var queue=app.run("renderQueue.list",{}), entry=queue.items[0];
                    if (!entry || entry.id!==work.renderId) throw Error("Render queue changed");
                    var progress=queue.progress || {};
                    if (queue.rendering) return {
                        percent:Math.floor(100*(progress.done||0)/Math.max(1,entry.frames)),
                        count:(progress.done||0)+" / "+entry.frames,label:title+item.views[video]+".mp4"
                    };
                    if (!entry.last_timing || entry.last_timing.frames!==entry.frames) throw Error("Incomplete render: "+item.name);
                    app.run("renderQueue.remove",{index:1});
                    work.renderId=null;
                    video++;
                }
                if (video<item.views.length){
                    requireEmptyQueue();
                    var name=item.views[video],path=prefix+name+".mp4";
                    if (new File(path).exists) throw Error(path);
                    work.renderId=queueVideo(result,name,path,item.bitrate);
                    app.run("renderQueue.render",{wait:false});
                    return {percent:0,label:title+name+".mp4"};
                }
                writeQueueFile(prefix+"report.json",{settings:item,analysis:result.report});
                index++;
                if (index===config.jobs.length) return {done:true,quickResult:index+" · "+config.output};
                work.finish(true);
                work.finish=null;
                job=nextPair();
                return {percent:0,label:config.jobs[index].name};
            };
            return work;
        }
        if (config.jobs[0].views.length) requireEmptyQueue();
        job=nextPair();
        beginQueue();
    }
    function suggestPairs(files){
        var groups={},pairs=[];
        for (var i=0;i<files.length;i++){
            var file=files[i], stem=file.name.replace(/\.(mp4|mov|m4v|avi|mkv|mts|m2ts|webm)$/i,"");
            if (stem===file.name) continue;
            var match=/(^|[_. -])(left|right|links|rechts|l|r)(?=$|[_. 0-9-])/i.exec(stem);
            if (!match) continue;
            var key="$"+stem.replace(match[0],match[1]).toLowerCase();
            var group=groups[key] || (groups[key]=[[],[]]);
            group[/^l/i.test(match[2])?0:1].push(file);
        }
        for (var id in groups){
            var sides=groups[id];
            if (sides[0].length===1 && sides[1].length===1) pairs.push([sides[0][0],sides[1][0]]);
        }
        return pairs;
    }
    batchButton.onClick=function(){
        if (job) return;
        var dialog=new Window("dialog",batchButton.text),pairs=[];
        dialog.alignChildren="fill";
        if (!app.run("prefs.get",{key:"scripting.allowScriptsWriteFiles"})) {
            var hint=dialog.add("statictext",undefined,_Translate("Für den Export Schreibzugriff erlauben")+"\nSettings › Scripting & Expressions › Allow Scripts to Write Files and Access Network",{multiline:true});
            hint.preferredSize=[480,65];
        }
        function button(parent,label,action){
            parent.add("button",undefined,_Translate(label)).onClick=function(){
                try { action(); } catch(error){ alert(String(error)); }
            };
        }
        function option(parent,label,value){
            var box=parent.add("checkbox",undefined,_Translate(label));
            box.value=value;
            return box;
        }
        var row=dialog.add("group");
        var list=dialog.add("dropdownlist",undefined,[]);
        list.preferredSize.width=480;
        var paths=dialog.add("statictext",undefined,"",{multiline:true});
        paths.preferredSize=[480,60];
        function selected(){return list.selection?list.selection.index:-1;}
        list.onChange=function(){
            var pair=pairs[selected()];
            paths.text=pair?"L   "+pair[0].fsName+"\nR   "+pair[1].fsName:"";
        };
        function refresh(index){
            list.removeAll();
            for (var i=0;i<pairs.length;i++) list.add("item",(i+1)+" · "+pairs[i][0].name+" / "+pairs[i][1].name);
            if (pairs.length) list.selection=Math.max(0,Math.min(index,pairs.length-1));
            list.onChange();
        }
        button(row,"Paar hinzufügen",function(){
            var left=File.openDialog(_Translate("Video links"));
            if (!left) return;
            var right=File.openDialog(_Translate("Video rechts"));
            if (right){pairs.push([left,right]);refresh(pairs.length-1);}
        });
        button(row,"Ordner durchsuchen",function(){
            var folder=Folder.selectDialog(_Translate("Ordner durchsuchen"));
            if (!folder) return;
            var found=suggestPairs(folder.getFiles());
            var first=pairs.length;
            found.forEach(function(pair){
                if (!pairs.some(function(existing){
                    return existing[0].fsName===pair[0].fsName && existing[1].fsName===pair[1].fsName;
                })) pairs.push(pair);
            });
            refresh(first);
            alert(found.length+" · "+_Translate("Eindeutige L/R-Paare. Weitere Paare manuell hinzufügen."));
        });
        button(row,"L ↔ R",function(){var i=selected();if(i>=0){pairs[i].reverse();refresh(i);}});
        button(row,"Entfernen",function(){var i=selected();if(i>=0){pairs.splice(i,1);refresh(i);}});
        var sync=option(dialog,"Automatisch synchronisieren",true);
        var color=option(dialog,"Farben angleichen",true);
        var steady=option(dialog,"Beide Augen gemeinsam stabilisieren",false);
        var convergence=convergenceControls(dialog);
        var delivery=deliveryControls(dialog);
        var subframe=option(dialog,"Subframe-Synchronisation (Bildmischung)",fractional.value);
        var adaptive=option(dialog,"Adaptive Analyse",true);
        var dynamic=option(dialog,"Dynamischer Bildbeschnitt",false);
        var optics=dialog.add("group");
        var strength=_Input(optics,_Translate("Weitwinkel (%)"),0);
        var rightStrengthField=_Input(optics,_Translate("Rechts (%) – leer = links"),"");
        var aspect=optics.add("dropdownlist",undefined,["Original","1.85:1","2.35:1","2.39:1"]);
        aspect.selection=0;
        var settings=dialog.add("group");
        var intervalField=_Input(settings,_Translate("Intervall (s)"),5);
        var rate=_Input(settings,"MP4 · H.264 (kbit/s)",16000);
        var outputs=dialog.add("group");
        var sbs=option(outputs,"Side-by-Side Full",true);
        var ana=option(outputs,"Anaglyph Rot/Cyan",false);
        var project=option(dialog,"Kopie des gesamten Projekts nach jedem Paar (.ecproj)",true);
        var destination=dialog.add("group");
        var pathField=destination.add("edittext",undefined,"");
        pathField.characters=34;
        button(destination,"Zielordner",function(){
            var folder=Folder.selectDialog(_Translate("Zielordner"));
            if (folder) pathField.text=folder.fsName;
        });
        function collect(){
            if (!pairs.length) throw Error(_Translate("Beide Videos auswählen."));
            var folder=new Folder(pathField.text);
            if (!pathField.text || !folder.exists) throw Error(_Translate("Ausgabeordner prüfen"));
            var a=_Bound(strength,95),b=/\S/.test(rightStrengthField.text)?_Bound(rightStrengthField,95):a;
            var seconds=_Number(intervalField.text),bitrate=_Number(rate.text);
            if (!(seconds>0 && bitrate>=1 && bitrate===Math.floor(bitrate))) throw Error("s / kbit/s");
            var views=[];
            if (sbs.value) views.push("sbs");
            if (ana.value) views.push("anaglyph");
            if (!views.length && !project.value) throw Error("MP4 / .ecproj");
            var jobs=[];
            for (var i=0;i<pairs.length;i++){
                var left=pairs[i][0],right=pairs[i][1];
                if (!left.exists || !right.exists || left.fsName.toLowerCase()===right.fsName.toLowerCase()) throw Error(_Translate("Beide Videos auswählen."));
                var name=(i+1)+"-"+left.name.replace(/\.[^.]+$/,"").replace(/[^a-zA-Z0-9_.-]/g,"_")+"-3D";
                var target=new Folder(folder.fsName+"/"+name);
                if (target.exists) throw Error(target.fsName+" – "+_Translate("Bereits vorhanden"));
                jobs.push({name:name,delivery:delivery.read(),subframe:subframe.value,convergence:convergence(),left:left.fsName,right:right.fsName,offset:sync.value?"auto":0,
                    interval:seconds,optics:(a || b)?opticsModel:null,lens:[a,b],format:batchFormats[aspect.selection.index],color:color.value,
                    steady:steady.value,adaptive:adaptive.value,dynamicCrop:dynamic.value,views:views,bitrate:bitrate});
            }
            return {output:folder.fsName,project:project.value,jobs:jobs};
        }
        var actions=dialog.add("group");
        button(actions,"Abbrechen",function(){dialog.close(0);});
        button(actions,"µGulp JSON",function(){
            var config=collect();
            var exportDialog=new Window("dialog","µGulp · batch.local.json");
            exportDialog.alignChildren="fill";
            var json=exportDialog.add("edittext",undefined,JSON.stringify(config,null,2),{multiline:true,readonly:true,scrolling:true});
            json.preferredSize=[500,300];
            var controls=exportDialog.add("group");
            button(controls,"Abbrechen",function(){exportDialog.close(0);});
            button(controls,"JSON …",function(){
                var file=File.saveDialog("µGulp · batch.local.json");
                if (!file) return;
                writeQueueFile(/\.json$/i.test(file.fsName)?file.fsName:file.fsName+".json",config);
                exportDialog.close(1);
            });
            exportDialog.show();
        });
        button(actions,"Starten",function(){
            var config=collect();
            startBatch(config);
            dialog.close(1);
        });
        dialog.show();
    };

    function beginQueue(){
        callback="ecs3dQuick"+Date.now();
        $.global[callback]=_Tick;
        _Busy(true);
        _Schedule();
    }

    function _Schedule() {
        timer = app.scheduleTask("$.global." + callback + "()", job && (job.tracking || job.renderId) ? 150 : 10, false);
    }
    function _Tick() {
        timer = null;
        if (!job) return;
        try {
            var state = job.step();
            if (state.done) {
                if (state.quickResult) {
                    _Finish(state.quickResult,true);
                    return;
                }
                if (state.outputSummary!==undefined) {
                    _Finish(state.outputSummary,state.valid>0);
                    return;
                }
                if (state.order!==undefined) {
                    var message=state.order>0 ? "Vermutlich richtig" :
                        state.order<0 ? "Vermutlich vertauscht" : "Augenfolge unklar";
                    _Finish(_Translate(message),true);
                    return;
                }
                var summary=_Summary(state.result,state.count,state.single);
                _Finish(summary,true);
                if (!state.single && autoInspect.value && state.result.region) {
                    var target=AlignmentTarget(), start=target.layer.startTime;
                    tabs.selection=qualityTab;
                    status.text=beginOutputCheck(target,[start+state.result.region[0],start+state.result.region[1]]);
                }
                return;
            }
            bar.value = state.percent;
            var counter = state.percent+" %"+(state.count ? " · "+state.count : "");
            status.text = counter+" · "+state.label;
            if (progressWindow) {
                progressWindow.meter.value = state.percent;
                progressWindow.label.text = state.label;
                progressWindow.counter.text = counter;
            }
            _Schedule();
        } catch (error) { _Finish(String(error),false); }
    }
    cancel.onClick = function () {
        if (job && (job.finish || job.tracking)) {
            _Finish(_Translate("Abgebrochen."),false);
            return;
        }
        _Finish(job && job.outputCheck ? _Translate("Prüfung abgebrochen") :
            "Analyse abgebrochen. Keine Keyframes gesetzt.",false);
    };
    panel.onClose = function () {
        _StopFollowing();
        if (job) cancel.onClick();
        return true;
    };
    analyze.onClick = function () { _StartAnalysis(false); };
    function _StartAnalysis(single,convergenceOnly) {
        if (job) return;
        try {
            var selection = convergenceOnly ? "6" : _AnalysisSelection();
            if (single) {
                selection = selection.split(",").filter(function(id){return Number(id)<=5;}).join(",");
                if (!selection) throw new Error("Select a geometry parameter.");
            }
            job = StartStereoAnalysis(single ? 1 : _Number(interval.text),selection,single || convergenceOnly || replace.value,
                _DepthOptions(),!single && !convergenceOnly && selectedLocalMatch(),reuse.value ? imageCache : null,single);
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
    function _ReadControls(reuseMeasurementList) {
        _DisplayRange(app.project && app.project.activeItem);
        var effect = AlignmentTarget();
        var pairComp=effect.layer.containingComp;
        if (syncOwner!==pairComp.id && effect.layer.name==="Right") {
            var leftEye=pairComp.layer("Left");
            if (leftEye) {
                var offset=PairOffset(leftEye,effect.layer,1/pairComp.frameDuration);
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
                var previewMode=display ? Math.round(display.property(1).value)-1 : original;
                view.selection=previewMode===13 ? 11 : previewMode;
                showDepthLegend();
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
            panelGoals.restore(options);
            joint.value=options.joint!==false;
            geometrySmooth.text=String(options.geometrySmooth || 0);
            tolerance.text=String(options.tolerance===undefined ? 2 : options.tolerance);
            depthMode.selection=options.mode;
            depthOffset.text=String(options.offset || 0);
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
        if (tabs.selection===diagnostics) {
            if (!reuseMeasurementList) _LoadMeasurements(false);
            else {
                // Scrubbing only changes the selected measurement. Rebuilding the
                // entire list would sample every animated property on every tick.
                var index=measurementFrames.indexOf(Math.round(comp.time/comp.frameDuration));
                changingMeasurement=true;
                try {
                    measurementTimes.selection=index<0 ? null : index;
                    if (index>=0) {
                        if (!graph || graph.key[0]!==comp.time-effect.layer.startTime) pointIndex.text="1";
                        _ShowPoint();
                    } else {
                        graph=null;
                        diagnosticLabel.text="—";
                        validationLabel.text="";
                        _RefreshGraph();
                    }
                } finally { changingMeasurement=false; }
            }
        }
        _KeyInfo(effect,data);
        displayedComp = comp.id;
        displayedFrame = Math.round(comp.time/comp.frameDuration);
        for (var i = 0; i < fields.length; i++) {
            centers[i] = effect.property(i+1).valueAtTime(comp.time, true);
            fields[i].text = String(centers[i]);
            sliders[i].value = sliderCenter;
            lastPositions[i] = 0;
            fineDrag[i] = false;
            sliders[i].enabled = true;
        }
        return effect.layer.name + " · 12 Regler bereit · " + comp.time + " s";
    }
    read.onClick=_Run(function(){return _ReadControls(false);});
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
            (first<=6 && autoCrop.value ? "\n"+_CropSelection(single.value) : "");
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
            selection, replace.value ? "replace" : "keep",false,selectedLocalMatch(),protectManual.value);
        _RevealKeys();
        return count + " Parameter aktualisiert.";
    });
    // The local Gulp queue runs each pair in a fresh EffectCraft process.
    if (typeof ecs3dBatchJob!=="undefined") {
        var request=ecs3dBatchJob;
        request.plugins.forEach(function(path){app.run("effect.plugins.load",{path:path});});
        var options=batchOptions(request);
        options.blocking=true;
        job=createQuickJob(options);
        var state,progress=-10;
        do {
            state=job.step();
            if (state.percent>=progress+10 || state.percent<progress) {
                progress=state.percent;
                $.writeln(progress+"% "+state.label);
            }
        } while (!state.done);
        job.finish(true);
        job=null;
        request.outputs.forEach(function(output){
            queueVideo(state,output.view,output.path,request.bitrate);
        });
        if (request.outputs.length) {
            app.run("renderQueue.render",{wait:true});
            var queue=app.run("renderQueue.list",{});
            if (queue.items.length!==request.outputs.length || queue.items.some(function(item){
                return !item.last_timing || item.last_timing.frames!==item.frames;
            })) throw Error("Incomplete stereo render.");
            request.outputs.forEach(function(){app.run("renderQueue.remove",{index:1});});
        }
        $.writeln("ECS3D_RESULT "+JSON.stringify(state.report));
        return;
    }
    read.onClick();
    panel.onResizing = panel.onResize = function () { this.layout.resize(); };
    _BindLabels(panel);
    _Language();
    if (compact.value) compactLayout();
    $.global[followName]=_FollowFrame;
    _FollowFrame();
    if (panel instanceof Window) panel.show();
}(this));
