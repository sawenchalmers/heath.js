// Saving data as a file the browser downloads.
/** Download `data` as a JSON file called `fileName` (the browser saves it, usually in Downloads). */
export const downloadJson = (data: unknown, fileName: string): void => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * A snapshot's file name, `[name]_YYMMDD_HHMMSS.heath.json` in local time: the current option's name until projects
 * have names (#56), or "heath" for the starting baseline. Characters file systems refuse and spaces become "-".
 */
export const snapshotFileName = (optionName: string | undefined, now = new Date()): string => {
  const two = (n: number) => String(n).padStart(2, '0');
  const short = Array.from((optionName ?? '').replace(/[\\/:*?"<>|\s]+/g, '-')).slice(0, 60).join('');
  const cleaned = short.replace(/^[-.]+|[-.]+$/g, '');
  const name = !cleaned || cleaned === 'Baseline' ? 'heath' : cleaned;
  const date = `${two(now.getFullYear() % 100)}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  return `${name}_${date}_${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.heath.json`;
};
