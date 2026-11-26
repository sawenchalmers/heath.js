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

/** The local date and time as YYYY-MM-DD-HHmm, for file names, so files saved on the same day don't clash. */
export const fileTimestamp = (now = new Date()): string => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
};
