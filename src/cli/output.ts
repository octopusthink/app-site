import { styleText } from 'node:util';

/** A problem to explain to whoever ran the command, without a stack trace. */
export class CliError extends Error {}

export const log = (message = '') => console.log(message);
export const success = (message: string) => console.log(`${styleText('green', '✓')} ${message}`);
export const warn = (message: string) => console.warn(`${styleText('yellow', '!')} ${message}`);
export const failure = (message: string) => console.error(`${styleText('red', '✗')} ${message}`);
export const code = (text: string) => styleText('cyan', text);
