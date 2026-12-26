// Şimşek kurulumu. Yönetici izni istemez; yalnızca bu kullanıcı için kurar.
//   şimşekkurulum.exe            kur
//   şimşekkurulum.exe /kaldir    kaldır (Windows Ayarlar > Uygulamalar'dan da olur)
//   /sessiz                      soru ve ileti gösterme
//   /deneme:<klasör>             gerçek ayarlara dokunmadan bu klasöre ve ayrı bir kayıt dalına kur (test için)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Şimşek kurulumu")]
[assembly: AssemblyProduct("Şimşek")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Kurulum {
  const string Tur = "Simsek.Dosya", Uzanti = ".simsek", Eklenti = "simsek-dili.simsek";
  static string hedef, siniflar = @"Software\Classes", ortam = "Environment", kaldirma = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Simsek", kodEk = "";
  static bool sessiz, deneme;

  [DllImport("shell32.dll")] static extern void SHChangeNotify(int olay, int bayrak, IntPtr a, IntPtr b);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr p, uint m, IntPtr w, string l, uint b, uint sure, out IntPtr r);

  [STAThread] static int Main(string[] a) {
    Application.EnableVisualStyles();
    hedef = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Simsek");
    bool kaldir = false;
    foreach (string s in a) {
      if (s == "/sessiz") sessiz = true; else if (s == "/kaldir") kaldir = true;
      else if (s.StartsWith("/deneme:")) {
        string d = Path.GetFullPath(s.Substring(8)); deneme = true; hedef = Path.Combine(d, "Simsek"); string k = @"Software\SimsekDeneme\";
        siniflar = k + "Classes"; ortam = k + "Environment"; kaldirma = k + "Uninstall"; kodEk = " --extensions-dir \"" + Path.Combine(d, "eklentiler") + "\" --user-data-dir \"" + Path.Combine(d, "veri") + "\"";
      }
    }
    try { return kaldir ? Kaldir() : Kur(); }
    catch (Exception e) { if (!sessiz) MessageBox.Show("İşlem tamamlanamadı:\n\n" + e.Message, "Şimşek", MessageBoxButtons.OK, MessageBoxIcon.Error); else Console.Error.WriteLine(e); return 1; }
  }

  static int Kur() {
    if (!sessiz && MessageBox.Show("Şimşek bu bilgisayara kurulacak:\n\n• .simsek dosyaları tanınacak\n• VS Code'a Şimşek eklentisi eklenecek\n• Terminalde \"simsek dosya.simsek\" komutu çalışacak\n\nDevam edilsin mi?", "Şimşek", MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK) return 2;
    // 1) dosyalar
    Directory.CreateDirectory(hedef); string src = Path.Combine(hedef, "src"); if (Directory.Exists(src)) Directory.Delete(src, true);
    using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("paket.zip")) using (ZipArchive z = new ZipArchive(s))
      foreach (ZipArchiveEntry e in z.Entries) { string y = Path.Combine(hedef, e.FullName.Replace('/', '\\')); Directory.CreateDirectory(Path.GetDirectoryName(y)); e.ExtractToFile(y, true); }
    string ben = Assembly.GetExecutingAssembly().Location, kopya = Path.Combine(hedef, "kaldir.exe"); if (!string.Equals(ben, kopya, StringComparison.OrdinalIgnoreCase)) File.Copy(ben, kopya, true);
    // 2) VS Code ve akrabaları
    List<string> olan = new List<string>(), olmayan = new List<string>(); string duzenleyici = null;
    foreach (string[] k in Editorler()) { if (!File.Exists(k[1])) continue; if (duzenleyici == null && File.Exists(k[2])) duzenleyici = k[2]; (Kod(k[1], "--install-extension \"" + Path.Combine(hedef, "simsek.vsix") + "\" --force") ? olan : olmayan).Add(k[0]); }
    // 3) .simsek uzantısı: çift tıklama düzenleyicide açar, sağ tıklama çalıştırır, Yeni menüsüne eklenir
    string simge = Path.Combine(hedef, "simsek.ico"), ac = duzenleyici != null ? "\"" + duzenleyici + "\" \"%1\"" : "\"" + Path.Combine(Environment.SystemDirectory, "notepad.exe") + "\" \"%1\"";
    Yaz(siniflar + @"\" + Uzanti, "", Tur); Yaz(siniflar + @"\" + Uzanti, "PerceivedType", "text"); Yaz(siniflar + @"\" + Uzanti, "Content Type", "text/plain");
    Yaz(siniflar + @"\" + Uzanti + @"\OpenWithProgids", Tur, ""); Yaz(siniflar + @"\" + Uzanti + @"\ShellNew", "NullFile", "");
    string t = siniflar + @"\" + Tur; Yaz(t, "", "Şimşek dosyası"); Yaz(t + @"\DefaultIcon", "", "\"" + simge + "\"");
    Yaz(t + @"\shell", "", "open"); Yaz(t + @"\shell\open\command", "", ac);
    Yaz(t + @"\shell\calistir", "", "Şimşek ile çalıştır"); Yaz(t + @"\shell\calistir", "Icon", "\"" + simge + "\""); Yaz(t + @"\shell\calistir\command", "", "\"" + Path.Combine(hedef, "calistir.cmd") + "\" \"%1\"");
    // 4) simsek komutu ve Uygulamalar listesi
    Yol(true);
    Yaz(kaldirma, "DisplayName", "Şimşek"); Yaz(kaldirma, "DisplayVersion", "1.0.0"); Yaz(kaldirma, "DisplayIcon", simge); Yaz(kaldirma, "InstallLocation", hedef); Yaz(kaldirma, "UninstallString", "\"" + kopya + "\" /kaldir");
    Bildir();
    if (sessiz) return olmayan.Count > 0 ? 3 : 0;
    string m = "Şimşek kuruldu. Artık sonu .simsek olan her dosya tanınıyor.\n\n";
    m += olan.Count > 0 ? "• " + string.Join(", ", olan.ToArray()) + ": eklenti kuruldu, F5 kodu çalıştırır (açıksa bir kez kapatıp aç)\n" : olmayan.Count == 0 ? "• VS Code bulunamadı; dosyalar Not Defteri ile açılacak\n" : "";
    if (olmayan.Count > 0) m += "• " + string.Join(", ", olmayan.ToArray()) + ": eklenti kurulamadı. Elle kurmak için: Eklentiler > ... > VSIX'ten yükle > " + Path.Combine(hedef, "simsek.vsix") + "\n";
    if (!NodeVar()) m += "• Node.js bulunamadı; VS Code dışında kod çalıştırmak için nodejs.org adresinden kur\n";
    if (MessageBox.Show(m + "\nÖrnek dosya açılsın mı?", "Şimşek", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes) {
      string b = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "ornek.simsek"); if (!File.Exists(b)) File.Copy(Path.Combine(hedef, "ornek.simsek"), b);
      ProcessStartInfo p = duzenleyici != null ? new ProcessStartInfo(duzenleyici, "\"" + b + "\"") : new ProcessStartInfo("notepad.exe", "\"" + b + "\""); p.UseShellExecute = false; Process.Start(p);
    }
    return 0;
  }

  static int Kaldir() {
    if (!sessiz && MessageBox.Show("Şimşek kaldırılsın mı? Kendi .simsek dosyaların silinmez.", "Şimşek", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 2;
    foreach (string[] k in Editorler()) if (File.Exists(k[1])) Kod(k[1], "--uninstall-extension " + Eklenti);
    using (RegistryKey u = Registry.CurrentUser.OpenSubKey(siniflar + @"\" + Uzanti)) if (u != null && (u.GetValue("") as string) == Tur) { u.Close(); Registry.CurrentUser.DeleteSubKeyTree(siniflar + @"\" + Uzanti, false); }
    Registry.CurrentUser.DeleteSubKeyTree(siniflar + @"\" + Tur, false); Registry.CurrentUser.DeleteSubKeyTree(kaldirma, false); Yol(false); Bildir();
    foreach (string f in new[] { "simsek.mjs", "simsek.cmd", "calistir.cmd", "simsek.ico", "simsek.vsix", "ornek.simsek" }) File.Delete(Path.Combine(hedef, f));
    string s = Path.Combine(hedef, "src"); if (Directory.Exists(s)) Directory.Delete(s, true);
    if (!sessiz) MessageBox.Show("Şimşek kaldırıldı.", "Şimşek", MessageBoxButtons.OK, MessageBoxIcon.Information);
    // çalışan program kendini silemez: kapanınca sil, klasör boşsa onu da kaldır
    ProcessStartInfo p = new ProcessStartInfo("cmd.exe", "/c ping -n 3 127.0.0.1 >nul & del \"" + Path.Combine(hedef, "kaldir.exe") + "\" & rmdir \"" + hedef + "\""); p.CreateNoWindow = true; p.UseShellExecute = false; p.WorkingDirectory = Path.GetTempPath(); Process.Start(p);
    return 0;
  }

  static List<string[]> Editorler() { // ad, komut satırı aracı, program
    List<string[]> l = new List<string[]>(); string y = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"), g = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
    foreach (string k in new[] { y, g }) {
      l.Add(new[] { "VS Code", Path.Combine(k, @"Microsoft VS Code\bin\code.cmd"), Path.Combine(k, @"Microsoft VS Code\Code.exe") });
      l.Add(new[] { "VS Code Insiders", Path.Combine(k, @"Microsoft VS Code Insiders\bin\code-insiders.cmd"), Path.Combine(k, @"Microsoft VS Code Insiders\Code - Insiders.exe") });
      l.Add(new[] { "Cursor", Path.Combine(k, @"cursor\resources\app\bin\cursor.cmd"), Path.Combine(k, @"cursor\Cursor.exe") });
      l.Add(new[] { "VSCodium", Path.Combine(k, @"VSCodium\bin\codium.cmd"), Path.Combine(k, @"VSCodium\VSCodium.exe") });
    }
    return l;
  }
  static bool Kod(string cmd, string args) {
    ProcessStartInfo p = new ProcessStartInfo("cmd.exe", "/s /c \"\"" + cmd + "\" " + args + kodEk + "\""); p.CreateNoWindow = true; p.UseShellExecute = false;
    using (Process s = Process.Start(p)) { if (!s.WaitForExit(120000)) return false; return s.ExitCode == 0; }
  }
  static void Yaz(string anahtar, string ad, string deger) { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(anahtar)) k.SetValue(ad, deger); }
  static void Yol(bool ekle) { // kullanıcının Path değişkeni: %DEĞİŞKEN% yazımı ve değer türü korunur
    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(ortam)) {
      string eski = k.GetValue("Path", "", RegistryValueOptions.DoNotExpandEnvironmentNames) as string ?? ""; bool var = false; List<string> l = new List<string>();
      foreach (string s in eski.Split(';')) { bool biz = string.Equals(s.Trim().TrimEnd('\\'), hedef, StringComparison.OrdinalIgnoreCase); var |= biz; if (!biz || ekle) l.Add(s); }
      if (ekle == var && ekle || !ekle && !var) return;
      if (ekle) { while (l.Count > 0 && l[l.Count - 1] == "") l.RemoveAt(l.Count - 1); l.Add(hedef); }
      RegistryValueKind tur = Array.IndexOf(k.GetValueNames(), "Path") >= 0 ? k.GetValueKind("Path") : RegistryValueKind.ExpandString; k.SetValue("Path", string.Join(";", l.ToArray()), tur);
    }
  }
  static bool NodeVar() { foreach (string d in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';')) try { if (d != "" && File.Exists(Path.Combine(d.Trim('"'), "node.exe"))) return true; } catch (ArgumentException) { } return false; }
  static void Bildir() { if (deneme) return; IntPtr r; SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); SendMessageTimeout((IntPtr)0xffff, 0x1A, IntPtr.Zero, "Environment", 2, 3000, out r); }
}
