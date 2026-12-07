using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Windows.Forms;

internal static class WorkbenchFilePicker
{
    private sealed class DialogOwner : IWin32Window
    {
        public DialogOwner(IntPtr handle) { Handle = handle; }
        public IntPtr Handle { get; private set; }
    }

    private static IWin32Window FindOwner(string[] args, int position)
    {
        int processId;
        if (args.Length <= position || !int.TryParse(args[position], out processId)) return null;
        try
        {
            using (var process = Process.GetProcessById(processId))
            {
                var handle = process.MainWindowHandle;
                return handle == IntPtr.Zero ? null : new DialogOwner(handle);
            }
        }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        string selected;
        if (args.Length >= 1 && args.Length <= 2 && args[0] == "directory")
        {
            using (var picker = new FolderBrowserDialog())
            {
                if (picker.ShowDialog(FindOwner(args, 1)) != DialogResult.OK) return 0;
                selected = picker.SelectedPath;
            }
        }
        else if (args.Length >= 2 && args.Length <= 3 && args[0] == "save")
        {
            using (var picker = new SaveFileDialog
            {
                Title = "Local API",
                FileName = args[1],
                OverwritePrompt = true
            })
            {
                if (picker.ShowDialog(FindOwner(args, 2)) != DialogResult.OK) return 0;
                selected = picker.FileName;
            }
        }
        else return 2;

        using (var result = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)))
            result.WriteLine(selected);
        return 0;
    }
}
