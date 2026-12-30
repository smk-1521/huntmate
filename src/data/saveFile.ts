import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { Download } from '../domain/files';

/** Web: the browser downloads it. Phone: the share sheet opens, where a person can save it or send it on. */
export async function saveFile({ name, type, data }: Download): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(data);
  await Sharing.shareAsync(file.uri, { mimeType: type, dialogTitle: `Save ${name}` });
}

/** Web: opens the print window, where "Save as PDF" is a choice. Phone: makes the PDF, then opens the share sheet. */
export async function savePdf({ name, html }: { name: string; html: string }): Promise<void> {
  if (Platform.OS === 'web') return printPage(html, name.replace(/\.pdf$/, ''));
  // A4 in points.
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  await new File(uri).move(file);
  await Sharing.shareAsync(new File(Paths.cache, name).uri, { mimeType: 'application/pdf', dialogTitle: `Save ${name}` });
}

async function printPage(html: string, title: string): Promise<void> {
  if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
    // Phone browsers print the whole site from a hidden frame, so the page gets a tab of its own.
    const tab = window.open('', '_blank');
    if (!tab) throw new Error('the browser blocked the print page. Allow pop-ups for this site and try again');
    tab.document.write(html);
    tab.document.close();
    tab.setTimeout(() => tab.print(), 300);
    return;
  }
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  // No scripts may run in it: an AI wrote the page.
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:800px;height:1100px;border:0';
  const ready = new Promise((done) => (frame.onload = done));
  frame.srcdoc = html;
  document.body.append(frame);
  await ready;
  const page = frame.contentWindow!;
  const before = document.title;
  // Browsers suggest the name of the tab as the name of the PDF.
  document.title = title;
  page.onafterprint = () => {
    document.title = before;
  };
  page.focus();
  page.print();
}
