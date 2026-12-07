using System;
using System.IO;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
#if NET
using Json = System.Text.Json.JsonSerializer;
#else
using System.Web.Script.Serialization;
#endif

[DataContract]
class Frame {
    [DataMember(IsRequired=true)] public long offset { get; set; }
    [DataMember(IsRequired=true)] public int width { get; set; }
    [DataMember(IsRequired=true)] public int height { get; set; }
    [DataMember] public double scale { get; set; }
    [DataMember] public int[] origin { get; set; }
}

[DataContract]
class Request {
    [DataMember] public string op { get; set; }
    [DataMember] public int version { get; set; }
    [DataMember] public string frames { get; set; }
    [DataMember] public string effect { get; set; }
    [DataMember] public Frame frame { get; set; }
    [DataMember] public double[] flat { get; set; }
    [DataMember] public double time { get; set; }
    [DataMember] public double frame_rate { get; set; }
    [DataMember] public double[] frame_range { get; set; }
    [DataMember] public Frame image { get; set; }
    [DataMember] public string message { get; set; }
}

class NativeHelper {
    [DataContract]
    class Release {
        [DataMember] public string tag_name;
        [DataMember] public bool draft;
    }

    // Keep network work off the render thread and out of the helper protocol.
    static void CheckUpdates(object state) {
        try {
            string folder = AppDomain.CurrentDomain.BaseDirectory;
            string cache = Path.Combine(folder, "ecs3d-latest.txt");
            if (File.Exists(cache) && DateTime.UtcNow-File.GetLastWriteTimeUtc(cache)<TimeSpan.FromDays(1)) return;
            var request = (System.Net.HttpWebRequest)System.Net.WebRequest.Create(
                "https://api.github.com/repos/mamekudz/ECS3D/releases?per_page=10");
            request.UserAgent = "ECS3D-update-check";
            request.Timeout = request.ReadWriteTimeout = 5000;
            var reader = new DataContractJsonSerializer(typeof(Release[]));
            using (var response = request.GetResponse())
            using (var stream = response.GetResponseStream()) {
                foreach (Release release in (Release[])reader.ReadObject(stream)) {
                    if (release.draft || !System.Text.RegularExpressions.Regex.IsMatch(release.tag_name ?? "",
                        @"^v[0-9]+\.[0-9]+\.[0-9]+(-beta(\.[0-9]+)?)?$")) continue;
                    string temp = cache+"."+Guid.NewGuid().ToString("N");
                    try {
                        File.WriteAllText(temp,release.tag_name);
                        if (File.Exists(cache)) File.Replace(temp,cache,null);
                        else File.Move(temp,cache);
                    } finally { if (File.Exists(temp)) File.Delete(temp); }
                    return;
                }
            }
        } catch (Exception) {
            // Offline sessions and read-only installations still render normally.
        }
    }
    const string Id = "de.dongleware.ecs3d.local.native";
#if !NET
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
#endif
    static readonly DataContractJsonSerializer Reader = new DataContractJsonSerializer(typeof(Request));

    [System.Runtime.InteropServices.DllImport("ECS3DLocal", CallingConvention=System.Runtime.InteropServices.CallingConvention.Cdecl)]
    static extern int ec_render_native([System.Runtime.InteropServices.In, System.Runtime.InteropServices.Out] byte[] pixels,
        UIntPtr width, UIntPtr height, double[] parameters, UIntPtr count, byte[] previous, byte[] next);

    static Request Parse(string line) {
        if (line == null) throw new EndOfStreamException();
        using (var input = new MemoryStream(Encoding.UTF8.GetBytes(line)))
            return (Request)Reader.ReadObject(input);
    }

    static byte[] ReadPixels(FileStream file, Frame frame) {
        int size = checked(frame.width * frame.height * 16);
        if (frame.offset > file.Length - size) throw new EndOfStreamException();
        byte[] pixels = new byte[size];
        file.Position = frame.offset;
        for (int read = 0; read < size;) {
            int n = file.Read(pixels, read, size-read);
            if (n == 0) throw new EndOfStreamException();
            read += n;
        }
        return pixels;
    }

    static byte[] Neighbor(FileStream file, Request request, int direction, int depth) {
        double time = request.time + direction / request.frame_rate;
        double[] range = request.frame_range;
        if (range != null && range.Length == 2 && (time < range[0] || time >= range[1])) return null;
        Reply(new {op="input_at", time});
        while (true) {
            Request reply = Parse(Console.ReadLine());
            // The host may need another instance of this effect to supply the input.
            if (reply.op == "render") {
                try {
                    Render(file, reply, depth+1);
                    Reply(new {op="done"});
                } catch (Exception error) {
                    Reply(new {op="error",message=error.Message});
                }
                continue;
            }
            if (reply.op == "destroy") continue;
            if (reply.op == "padding") { Reply(new {op="padding",pixels=0}); continue; }
            if (reply.op != "image") throw new InvalidDataException(reply.message ?? "Expected input_at image.");
            Frame image = reply.image, current = request.frame;
            if (image == null || image.width != current.width || image.height != current.height ||
                image.scale != current.scale || image.offset < 0 ||
                !System.Collections.StructuralComparisons.StructuralEqualityComparer.Equals(image.origin,current.origin))
                return null;
            return ReadPixels(file,image);
        }
    }

    static void Render(FileStream file, Request request, int depth) {
        Frame frame = request.frame;
        if (depth > 16) throw new InvalidDataException("Nested helper render limit exceeded.");
        if (file == null || request.effect != Id || frame == null || request.flat == null ||
            frame.width < 2 || frame.width % 2 != 0 || frame.height < 1 || frame.offset < 0)
            throw new InvalidDataException("Expected a full side-by-side frame and effect parameters.");
        byte[] pixels = ReadPixels(file,frame);
        byte[] previous = null, next = null;
        if (request.flat.Length > 17 && request.flat[17] > 0 && request.frame_rate > 0) {
            previous = Neighbor(file,request,-1,depth);
            next = Neighbor(file,request,1,depth);
        }
        int status = ec_render_native(pixels, (UIntPtr)frame.width, (UIntPtr)frame.height, request.flat,
                      (UIntPtr)request.flat.Length, previous, next);
        if (status == 2) throw new InvalidOperationException("GPU matching unavailable. Select Auto or CPU.");
        if (status != 0) throw new InvalidDataException("Local Match rejected the parameters.");
        file.Position = frame.offset;
        file.Write(pixels, 0, pixels.Length);
        file.Flush();
    }

    static void Reply(object value) {
        Console.WriteLine("@ec-helper " + Json.Serialize(value));
    }

    static int Main(string[] args) {
        if (args.Length != 1 || args[0] != "--effectcraft-helper") return 2;
        Console.InputEncoding = Console.OutputEncoding = new UTF8Encoding(false);
        var manifest = Json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(
            File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "local.json")));
        manifest["id"] = Id;
        manifest["api"] = 2;
        manifest["name"] = "ECS3D Local Match Native";
        System.Threading.ThreadPool.QueueUserWorkItem(CheckUpdates);
        FileStream file = null;
        string line;
        try {
            while ((line = Console.ReadLine()) != null) {
                try {
                    Request request = Parse(line);
                    switch (request.op) {
                        case "hello":
                            if (request.version != 1) throw new InvalidDataException("Expected helper protocol 1.");
                            if (file != null) file.Dispose();
                            file = new FileStream(request.frames, FileMode.Open, FileAccess.ReadWrite,
                                FileShare.ReadWrite | FileShare.Delete, 1);
                            Reply(new {op="hello", version=1, name="ECS3D", helper_version=manifest["version"], loads=new string[0]});
                            break;
                        case "describe":
                            Reply(new {op="effects", effects=new[]{new {manifest, padding=false}}, errors=new string[0]});
                            break;
                        case "render": Render(file, request, 0); Reply(new {op="done"}); break;
                        case "ping": Reply(new {op="pong"}); break;
                        case "destroy": break;
                        case "shutdown": return 0;
                        default: throw new InvalidDataException("Unsupported helper operation.");
                    }
                } catch (Exception error) {
                    Reply(new {op="error", message=error.Message});
                }
            }
        } finally {
            if (file != null) file.Dispose();
        }
        return 0;
    }
}
