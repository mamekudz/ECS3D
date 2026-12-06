using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

class Installer {
    static byte[] Resource(string name) {
        using (Stream source = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var buffer = new MemoryStream()) {
            source.CopyTo(buffer);
            return buffer.ToArray();
        }
    }

    static void Install(string root, string[] entries) {
        var rollback = new Stack<Action>();
        var cleanup = new List<string>();
        bool completed = false;
        string suffix = "." + Guid.NewGuid().ToString("N");
        try {
            for (int i=1; i<entries.Length; i++) {
                string[] fields = entries[i].Split('|');
                byte[] bytes = Resource("file"+(i-1));
                using (var sha = SHA256.Create()) {
                    string hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
                    if (!hash.Equals(fields[0],StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Checksum failed: "+fields[1]);
                }
                string target = Path.Combine(root,fields[1]);
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                string pending = target+suffix;
                string backup = pending+".bak";
                cleanup.Add(pending);
                File.WriteAllBytes(pending,bytes);
                if (File.Exists(target)) {
                    File.Replace(pending,target,backup);
                    rollback.Push(delegate { File.Replace(backup,target,null); });
                    cleanup.Add(backup);
                } else {
                    File.Move(pending,target);
                    rollback.Push(delegate { File.Delete(target); });
                }
            }
            completed = true;
        } catch (Exception failure) {
            var errors = new List<Exception> {failure};
            while (rollback.Count>0) {
                try { rollback.Pop()(); }
                catch (Exception error) { errors.Add(error); }
            }
            if (errors.Count>1) throw new AggregateException(errors);
            throw;
        } finally {
            foreach (string file in cleanup) {
                if (file.EndsWith(".bak") && !completed) continue;
                try { File.Delete(file); } catch (IOException) {}
            }
        }
    }

    [STAThread]
    static int Main(string[] args) {
        bool quiet = args.Length==1 && args[0]=="--quiet";
        if (args.Length!=0 && !quiet) return 2;
        bool german = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="de";
        try {
            string root = Path.Combine(Environment.GetEnvironmentVariable("APPDATA"),"EffectCraft");
            string[] entries = System.Text.Encoding.UTF8.GetString(Resource("index")).Split('\n');
            string title = "ECS3D "+entries[0]+" · Windows x64";
            string question = german
                ? "Bitte EffectCraft schließen. Panel, WASM-Effekte und native Erweiterung installieren oder aktualisieren?"
                : "Please close EffectCraft. Install or update the panel, WASM effects and native helper?";
            if (!quiet && MessageBox.Show(question+"\n\n"+root,title,MessageBoxButtons.OKCancel)!=DialogResult.OK) return 1;
            bool acquired;
            using (var mutex = new Mutex(true,"Local\\ECS3DSetup",out acquired)) {
                if (!acquired) throw new IOException("ECS3D Setup is already running.");
                Install(root,entries);
            }
            if (!quiet) MessageBox.Show((german ? "Installation abgeschlossen. EffectCraft starten und auswählen" :
                "Installation complete. Start EffectCraft and select")+"\n\nEffect > Scan for Effect Helpers\nWindow > ECS3D",title);
            return 0;
        } catch (Exception error) {
            if (!quiet) MessageBox.Show(error.Message,"ECS3D",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
