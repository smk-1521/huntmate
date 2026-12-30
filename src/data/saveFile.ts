import { File, Paths } from 'expo-file-system';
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
