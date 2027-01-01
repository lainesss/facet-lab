import * as echarts from "echarts";

/**
 * Milliseconds of a date written year first, read as the chart reads it, so that
 * every part of the app puts a row at the same moment. NaN for anything else.
 */
export function timeOf(value: string | null | undefined): number {
  const text = value?.trim() ?? "";
  return /^\d{4}[-/]\d{1,2}/.test(text)
    ? echarts.number.parseDate(text).getTime()
    : NaN;
}
