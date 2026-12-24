import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { parseStatement, toItems } from '../utils/cas';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const MESSAGES = {
    password: 'That password doesn\'t open this file. Use the one you chose when you asked for the statement.',
    needsPassword: 'This file has a password. Enter the one you chose when you asked for the statement.',
    broken: 'This file can\'t be opened. Please choose the PDF you got by email.',
    summary: 'This is a summary, which has no purchases or sales in it. Please ask for the "Detailed" statement.',
    demat: 'This is an NSDL or CDSL statement. It shows what you hold but not when you bought it. Please use the one from CAMS or KFintech.',
    empty: 'This PDF is a picture, so its text can\'t be read. Please choose the original file you got by email.',
    unknown: 'This doesn\'t look like a detailed CAMS or KFintech statement.'
};

/** Reads a statement on this device. Nothing is uploaded. Throws an Error with a message for the user. */
export const readStatement = async (file, password) => {
    const task = pdfjs.getDocument({ data: await file.arrayBuffer(), password, isEvalSupported: false, disableFontFace: true, verbosity: pdfjs.VerbosityLevel.ERRORS });
    try {
        const pdf = await task.promise;
        const pages = [];
        for (let number = 1; number <= pdf.numPages; number++) {
            pages.push(toItems(await (await pdf.getPage(number)).getTextContent()));
        }
        return parseStatement(pages);
    } catch (error) {
        if (error.name === 'PasswordException') throw new Error(password ? MESSAGES.password : MESSAGES.needsPassword);
        throw new Error(MESSAGES[error.code] || MESSAGES.broken);
    } finally {
        task.destroy();
    }
};
