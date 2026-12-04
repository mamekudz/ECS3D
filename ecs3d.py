import argparse
import json
from pathlib import Path

import cv2 as cv
import numpy as np
from scipy.optimize import differential_evolution


def matches(left, right):
    detector = cv.SIFT_create(2500)
    a, da = detector.detectAndCompute(cv.cvtColor(left, cv.COLOR_BGR2GRAY), None)
    b, db = detector.detectAndCompute(cv.cvtColor(right, cv.COLOR_BGR2GRAY), None)
    if da is None or db is None:
        return []
    pairs = cv.BFMatcher().knnMatch(da, db, k=2)
    return [(*a[p[0].queryIdx].pt, *b[p[0].trainIdx].pt)
            for p in pairs if len(p) == 2 and p[0].distance < .7 * p[1].distance]


def transform(params, w, h):
    angle, dy, scale, px, py = params
    center = np.array([[1/w, 0, -.5], [0, 1/w, -h/(2*w)], [0, 0, 1]])
    c, s = scale*np.cos(angle), scale*np.sin(angle)
    matrix = np.array([[c, -s, 0], [s, c, dy], [px, py, 1]])
    return np.linalg.inv(center) @ matrix @ center


def fit(points, w, h):
    if len(points) < 24:
        raise ValueError('Zu wenige Bildpaare mit passenden Merkmalen')
    data = np.asarray(points)
    def loss(params):
        projected = cv.perspectiveTransform(data[:, None, 2:].copy(), transform(params, w, h))
        error = projected[:, 0, 1] - data[:, 1]
        return np.mean(np.log1p(error**2))
    result = differential_evolution(loss, [(-.18,.18), (-.12,.12), (.85,1.15),
                                           (-.2,.2), (-.2,.2)], seed=42)
    matrix = transform(result.x, w, h)
    mapped = cv.perspectiveTransform(data[:, None, 2:].copy(), matrix)
    residual = np.abs(mapped[:, 0, 1] - data[:, 1])
    print(len(points), 'Punkte, vertikaler Medianfehler in Pixeln', np.median(residual))
    if np.median(residual) > 3:
        raise ValueError('Unzuverlässige Justierung. Synchronität und Motiv prüfen.')
    return result.x


def schedule(count, fps, args):
    if args.points:
        times = [float(value) for value in args.points.split(",")]
        frames = sorted(set(round(t * fps) for t in times))
        if frames[0] < 0 or frames[-1] >= count:
            raise ValueError("Justagepunkt außerhalb des Clips")
        return frames
    if args.auto is not None:
        if not np.isfinite(args.auto) or args.auto <= 0:
            raise ValueError("Intervall muss positiv sein")
        step = max(1, round(args.auto * fps))
        return sorted(set(range(0, count, step)) | {count - 1})
    return [0]


def analyze(a, b, indices, w, h, color):
    points, samples = [], []
    for index in indices:
        for cap in (a,b):
            if not cap.set(cv.CAP_PROP_POS_FRAMES,int(index)):
                raise IOError('Bildposition nicht erreichbar')
        left,right = a.read()[1],b.read()[1]
        if left is None or right is None:
            raise IOError('Analysebild fehlt')
        pairs = matches(left,right)
        points.extend(pairs)
        if color:
            for x,y,u,v in pairs:
                samples.append([left[int(y),int(x)],right[int(v),int(u)]])
    geometry = fit(points,w,h)
    gain, offset = np.ones(3), np.zeros(3)
    if color:
        low,high = np.percentile(samples,[10,90],axis=0)
        gain = np.clip((high[0]-low[0]+1)/(high[1]-low[1]+1),.5,2)
        offset = low[0]-gain*low[1]
    return np.concatenate((geometry,gain,offset))


def pack(left, right, mode):
    h, w = left.shape[:2]
    if mode == 'rows':
        left[1::2] = right[1::2]
        return left
    if mode == 'columns':
        left[:,1::2] = right[:,1::2]
        return left
    if mode == 'anaglyph':
        right[:,:,2] = left[:,:,2]
        return right
    frame = np.concatenate((left, right), axis=int(mode.startswith('sbs')))
    return cv.resize(frame, (w,h), interpolation=cv.INTER_AREA) if mode.endswith('half') else frame


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('left')
    parser.add_argument('right')
    parser.add_argument('output', type=Path)
    parser.add_argument('--mode', choices='sbs sbs-half tb tb-half rows columns anaglyph'.split(), default='sbs')
    parser.add_argument('--color', action='store_true')
    timing = parser.add_mutually_exclusive_group()
    timing.add_argument('--auto', nargs='?', const=5.0, type=float, metavar='SECONDS')
    timing.add_argument('--points', metavar='SECONDS,SECONDS,...')
    parser.add_argument('--range', dest='region', nargs=2, type=float, metavar=('START','END'),
                        help='Analyze only [START, END) in seconds and export keys only')
    parser.add_argument('--dx', type=float, default=0, help='Konvergenz in Pixeln')
    args = parser.parse_args()
    out = args.output.resolve()
    script = out.with_suffix('.jsx')
    if out.suffix.lower() != '.mp4' or out.exists() or script.exists() or out.with_suffix('.keys.jsx').exists() or out.with_suffix('.ecs3d.json').exists():
        parser.error('Neuen MP4-Dateinamen wählen')
    a, b = [cv.VideoCapture(path) for path in (args.left, args.right)]
    writer = None
    temp = out.with_suffix('.partial.mp4')
    if temp.exists():
        raise FileExistsError(temp)
    try:
        props = [cv.CAP_PROP_FRAME_WIDTH, cv.CAP_PROP_FRAME_HEIGHT, cv.CAP_PROP_FPS]
        w,h,fps = map(a.get, props)
        if [w,h,fps] != list(map(b.get, props)) or min(w,h,fps) <= 0:
            parser.error('Beide Videos müssen lesbar und gleich groß mit gleicher Bildrate sein')
        w,h = int(w),int(h)
        if w%2 or h%2:
            parser.error('Gerade Bildabmessungen erforderlich')
        count = int(min(cap.get(cv.CAP_PROP_FRAME_COUNT) for cap in (a,b)))
        if count < 1:
            raise ValueError("Keine gemeinsamen Bilder")
        region = None
        if args.region:
            first, stop = [round(t * fps) for t in args.region]
            if not 0 <= first < stop <= count:
                parser.error('Invalid analysis range')
            region = [first / fps, stop / fps]
            if args.points:
                frames = schedule(count, fps, args)
                if any(i < first or i >= stop for i in frames):
                    parser.error('Points must be inside the analysis range')
            else:
                if args.auto is None:
                    args.auto = 5.0
                frames = [first + i for i in schedule(stop-first, fps, args)]
        else:
            frames = schedule(count, fps, args)
        keys = []
        for position in frames:
            print("Justage bei Bild", position)
            indices = [position] if args.points or args.auto is not None else np.unique(
                np.linspace(0, count-1, 9, dtype=int))
            keys.append(analyze(a, b, indices, w, h, args.color))
        export_keys(out, frames, keys, fps, args, region)
        if region:
            return
        columns = np.asarray(keys).T
        for cap in (a,b):
            if not cap.set(cv.CAP_PROP_POS_FRAMES,0):
                raise IOError('Zurückspulen fehlgeschlagen')
        for index in range(count):
            left,right = a.read()[1],b.read()[1]
            if left is None or right is None:
                raise IOError(f'Lesefehler bei Bild {index}')
            values = [np.interp(index, frames, column) for column in columns]
            matrix = transform(values[:5], w, h)
            matrix[0] += args.dx * matrix[2]
            gain, offset = values[5:8], values[8:11]
            if args.color:
                right = np.clip(right*gain+offset,0,255).astype(np.uint8)
            frame = pack(left,cv.warpPerspective(right,matrix,(w,h)),args.mode)
            if writer is None:
                writer = cv.VideoWriter(str(temp),cv.VideoWriter_fourcc(*'mp4v'),fps,frame.shape[1::-1])
                if not writer.isOpened():
                    raise IOError('MP4-Encoder nicht verfügbar')
            writer.write(frame)
    finally:
        a.release()
        b.release()
        if writer is not None:
            writer.release()
    temp.rename(out)
    path = json.dumps(out.as_posix())
    script.write_text(f'var clip = app.project.importFile(new ImportOptions(new File({path})));\n'
                      f'var comp = app.project.items.addComp("ECS3D", {frame.shape[1]}, {frame.shape[0]}, 1, {count/fps}, {fps});\n'
                      'comp.layers.add(clip);\n',encoding='utf8')


def export_keys(out, frames, keys, fps, args, region):
    rows = [[frame_index/fps, np.degrees(key[0]), key[1]*w, key[2], key[3], key[4],
             args.dx, *key[5:8][::-1], *(key[8:11][::-1]/255)]
            for frame_index,key in zip(frames,keys)]
    template = Path(__file__).with_name("apply.jsx").read_text(encoding="utf8")
    panel = Path(__file__).with_name("ECS3D.jsx").read_text(encoding="utf8")
    template = template.replace("/*CORE*/", panel.split("(function (_host) {", 1)[0])
    data = dict(keys=rows, region=region, color=args.color, fps=fps)
    out.with_suffix(".ecs3d.json").write_text(json.dumps(data, indent=2, allow_nan=False), encoding="utf8")
    template = template.replace("/*KEYS*/[]", json.dumps(rows))
    template = template.replace("/*REGION*/null", json.dumps(region))
    template = template.replace("/*COLOR*/false", json.dumps(args.color))
    template = template.replace("/*FPS*/0", str(fps))
    out.with_suffix(".keys.jsx").write_text(template, encoding="utf8")


if __name__ == '__main__':
    main()
