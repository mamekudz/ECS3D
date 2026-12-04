function ApplyAlignment(data, scope, customStart, customEnd, selection, mode) {
    var keys = data.keys, region = data.region, fps = data.fps, color = data.color;
    if (!(keys instanceof Array) || !keys.length || !(fps > 0)) throw new Error("Invalid ECS3D data.");
    for (var i = 0; i < keys.length; i++) {
        if (keys[i].length !== 13 || (i && keys[i][0] <= keys[i - 1][0])) throw new Error("Invalid key order.");
        for (var j = 0; j < 13; j++) {
            if (typeof keys[i][j] !== "number" || !isFinite(keys[i][j])) throw new Error("Invalid key value.");
        }
    }
    var comp = app.project.activeItem;
    if (!comp || comp.selectedLayers.length !== 1 || !keys.length) {
        throw new Error("Select one right-eye layer and run a generated keys script.");
    }
    var layer = comp.selectedLayers[0];
    var effect = layer.property("ADBE Effect Parade").property("ECS3D Align");
    if (!effect) {
        throw new Error("Apply ECS3D Align first.");
    }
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
    var linear = KeyframeInterpolationType.LINEAR;
    var point = layer.startTime + keys[0][0];
    if (mode === "point" && !_Inside(point)) throw new Error("Abspielkopf außerhalb der Auswahl.");
    var plans = [];
    var seen = {};
    var ids = selection.split(",");
    function _Inside(_time) {
        return _time >= start - epsilon && _time < end - epsilon;
    }
    function _HasKey(_prop, _time) {
        return _prop.numKeys && Math.abs(_prop.keyTime(_prop.nearestKeyIndex(_time)) - _time) < epsilon;
    }
    function _Sample(_time, _id) {
        var t = _time - layer.startTime;
        for (var i = 1; i < keys.length; i++) {
            if (t <= keys[i][0]) {
                var a = keys[i - 1], b = keys[i];
                var weight = Math.max(0, (t - a[0]) / (b[0] - a[0]));
                return a[_id] + weight * (b[_id] - a[_id]);
            }
        }
        return keys[keys.length - 1][_id];
    }
    // Capture both guards before changing any curve.
    for (var j = 0; j < ids.length; j++) {
        var id = Number(ids[j]);
        if (!(id >= 1 && id <= (color ? 12 : 6) && id === Math.floor(id)) || seen[id]) {
            throw new Error("Invalid or duplicate control number.");
        }
        seen[id] = true;
        var prop = effect.property(id);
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
                if (guard >= layer.inPoint - epsilon && guard < layer.outPoint - epsilon && !_HasKey(prop, guard)) plan.add.push([guard, prop.valueAtTime(guard, true)]);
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
    app.beginUndoGroup("ECS3D Align");
    try {
        for (var p = 0; p < plans.length; p++) {
            var edit = plans[p];
            for (var r = 0; r < edit.remove.length; r++) edit.prop.removeKey(edit.remove[r]);
            for (var a = 0; a < edit.add.length; a++) {
                var pair = edit.add[a];
                edit.prop.setValueAtTime(pair[0], pair[1]);
                edit.prop.setInterpolationTypeAtKey(edit.prop.nearestKeyIndex(pair[0]), linear, linear);
            }
        }
    } finally {
        app.endUndoGroup();
    }
    return plans.length;
}

(function (_host) {
    var panel = _host instanceof Panel ? _host : new Window("palette", "ECS3D", undefined, {resizeable:true});
    panel.orientation = "column";
    panel.alignChildren = ["fill", "top"];
    var data = null;
    var load = panel.add("button", undefined, "Analyse laden …");
    var source = panel.add("statictext", undefined, "Keine Analyse geladen");
    var area = panel.add("panel", undefined, "Zeitbereich der Komposition");
    area.orientation = "column";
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
    var controls = panel.add("panel", undefined, "Parameter am aktuellen Bild");
    controls.orientation = "column";
    controls.alignChildren = ["fill", "top"];
    var names = ["Rotation (°)", "Höhe (px)", "Maßstab", "Perspektive X", "Perspektive Y", "Konvergenz (px)",
        "Rot Faktor", "Grün Faktor", "Blau Faktor", "Rot Offset", "Grün Offset", "Blau Offset"];
    var checks = [], fields = [], sliders = [], centers = [];
    var spans = [2, 25, 0.05, 0.05, 0.05, 100, 0.2, 0.2, 0.2, 0.1, 0.1, 0.1];
    function _Bind(_index) {
        var slider = sliders[_index], field = fields[_index];
        slider.onChanging = function () {
            field.text = String(Number((centers[_index] + slider.value * spans[_index] / 1000).toFixed(6)));
            checks[_index].value = true;
        };
        slider.onChange = slider.onChanging;
        field.onChange = function () {
            var value = Number(field.text.replace(",", "."));
            if (!isFinite(value)) return;
            centers[_index] = value;
            slider.value = 0;
            checks[_index].value = true;
        };
    }
    for (var i = 0; i < names.length; i++) {
        var row = controls.add("group");
        var check = row.add("checkbox", undefined, names[i]);
        check.preferredSize.width = 155;
        check.value = i < 5;
        checks.push(check);
        var slider = row.add("slider", undefined, 0, -1000, 1000);
        slider.preferredSize.width = 150;
        slider.enabled = false;
        sliders.push(slider);
        centers.push(0);
        var field = row.add("edittext", undefined, "");
        field.characters = 11;
        fields.push(field);
        _Bind(i);
    }
    var read = panel.add("button", undefined, "Werte am Abspielkopf lesen");
    var single = panel.add("checkbox", undefined, "Nur dieses Einzelbild korrigieren");
    var manual = panel.add("button", undefined, "Markierte Werte als Justagepunkt setzen");
    var replace = panel.add("checkbox", undefined, "Vorhandene Schlüssel im Bereich ersetzen");
    replace.value = false;
    var apply = panel.add("button", undefined, "Analyse im Bereich anwenden");
    apply.enabled = false;
    var status = panel.add("statictext", undefined, "Rechte Ebene mit ECS3D Align auswählen.", {multiline:true});
    status.preferredSize = [330, 55];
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
    load.onClick = _Run(function () {
        var file = File.openDialog("ECS3D-Analyse auswählen", "*.json");
        if (!file) return "Abgebrochen.";
        data = null;
        apply.enabled = false;
        if (!file.open("r")) throw new Error("Datei nicht lesbar.");
        try { data = JSON.parse(file.read()); } finally { file.close(); }
        source.text = file.name + " · " + data.keys.length + " Justagepunkte";
        for (var i = 6; i < 12; i++) checks[i].value = !!data.color;
        apply.enabled = true;
        return "Bereich und Parameter auswählen.";
    });
    read.onClick = _Run(function () {
        var comp = app.project.activeItem;
        var effect = comp.selectedLayers[0].property("ADBE Effect Parade").property("ECS3D Align");
        for (var i = 0; i < fields.length; i++) {
            centers[i] = effect.property(i+1).valueAtTime(comp.time, true);
            fields[i].text = String(centers[i]);
            sliders[i].value = 0;
            sliders[i].enabled = true;
        }
        return "Werte bei " + comp.time + " s gelesen.";
    });
    manual.onClick = _Run(function () {
        var comp = app.project.activeItem;
        var layer = comp.selectedLayers[0];
        var t = Math.round(comp.time / comp.frameDuration) * comp.frameDuration;
        var key = [t-layer.startTime];
        for (var i = 0; i < fields.length; i++) key.push(checks[i].value ? _Number(fields[i].text) : 0);
        var index = scope.selection.index;
        var selectedScope = ["work","custom","source"][index];
        var first = index === 1 ? _Number(from.text) : comp.workAreaStart;
        var end = index === 1 ? _Number(to.text) : comp.workAreaStart + comp.workAreaDuration;
        if (index !== 2 && !(t >= first - 0.000001 && t < end - 0.000001)) {
            throw new Error("Abspielkopf außerhalb der Auswahl.");
        }
        var count = ApplyAlignment({keys:[key], region:null, fps:1/comp.frameDuration, color:true},
            single.value ? "custom" : selectedScope, single.value ? t : first,
            single.value ? t+comp.frameDuration : end, _Selection(), "point");
        return count + " Parameter am aktuellen Bild gesetzt.";
    });
    apply.onClick = _Run(function () {
        var index = scope.selection.index;
        var count = ApplyAlignment(data, ["work","custom","source"][index],
            index === 1 ? _Number(from.text) : 0, index === 1 ? _Number(to.text) : 0,
            _Selection(), replace.value ? "replace" : "keep");
        return count + " Parameter aktualisiert.";
    });
    panel.onResizing = panel.onResize = function () { this.layout.resize(); };
    panel.layout.layout(true);
    if (panel instanceof Window) panel.show();
}(this));
