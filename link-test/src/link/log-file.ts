import { File, Paths } from 'expo-file-system';
import type { LogStore } from './event-log';

const logFile = () => new File(Paths.document, 'link-test-log.csv');

export const fileLogStore: LogStore = {
  read() {
    const file = logFile();
    return file.exists ? file.textSync() : '';
  },
  append(row) {
    const file = logFile();
    if (!file.exists) file.create();
    file.writeSync(row, { append: true });
  },
};
