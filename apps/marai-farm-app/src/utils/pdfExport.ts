import React from 'react';
import { createRoot } from 'react-dom/client';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { ReportDocument } from '../components/ReportDocument';
import {
  getReportFilename,
  type FarmReportSnapshot,
  type ReportType,
} from './reportBuilder';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MARGIN_X_MM = 10;
const MARGIN_TOP_MM = 10;
const MARGIN_BOTTOM_MM = 14;
const CONTENT_WIDTH_MM = A4_WIDTH_MM - MARGIN_X_MM * 2;
const MAX_Y_MM = A4_HEIGHT_MM - MARGIN_BOTTOM_MM;

function waitForFrames(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

export async function exportReportToPdf(
  snapshot: FarmReportSnapshot,
  reportType: ReportType,
): Promise<string> {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.width = '794px';
  host.style.padding = '12px';
  host.style.backgroundColor = '#ffffff';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  const root = createRoot(host);

  try {
    root.render(
      React.createElement(ReportDocument, {
        snapshot,
        reportType,
        chunkRows: true,
      }),
    );

    if (document.fonts?.ready) {
      await document.fonts.ready.catch(() => {});
    }
    await waitForFrames();

    const blocks = Array.from(host.querySelectorAll<HTMLElement>('[data-pdf-block="true"]'));
    const targets = blocks.length > 0 ? blocks : [host];

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    let cursorY = MARGIN_TOP_MM;
    let hasContentOnCurrentPage = false;

    for (const blockEl of targets) {
      const canvas = await html2canvas(blockEl, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });

      const imgHeightMm = (canvas.height * CONTENT_WIDTH_MM) / canvas.width;

      if (hasContentOnCurrentPage && cursorY + imgHeightMm > MAX_Y_MM) {
        doc.addPage();
        cursorY = MARGIN_TOP_MM;
        hasContentOnCurrentPage = false;
      }

      const maxUsableHeight = MAX_Y_MM - MARGIN_TOP_MM;
      if (imgHeightMm <= maxUsableHeight) {
        const imgData = canvas.toDataURL('image/png');
        doc.addImage(
          imgData,
          'PNG',
          MARGIN_X_MM,
          cursorY,
          CONTENT_WIDTH_MM,
          imgHeightMm,
          undefined,
          'FAST',
        );
        cursorY += imgHeightMm + 3;
        hasContentOnCurrentPage = true;
      } else {
        // Fallback safety slice if a single block ever exceeds full page height
        const pxPerMm = canvas.width / CONTENT_WIDTH_MM;
        const sliceHeightPx = Math.floor(maxUsableHeight * pxPerMm);
        let offsetPx = 0;

        while (offsetPx < canvas.height) {
          if (hasContentOnCurrentPage) {
            doc.addPage();
            cursorY = MARGIN_TOP_MM;
            hasContentOnCurrentPage = false;
          }
          const currentSlicePx = Math.min(sliceHeightPx, canvas.height - offsetPx);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = currentSlicePx;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              offsetPx,
              canvas.width,
              currentSlicePx,
              0,
              0,
              canvas.width,
              currentSlicePx,
            );
          }
          const sliceHeightMm = currentSlicePx / pxPerMm;
          const imgData = sliceCanvas.toDataURL('image/png');
          doc.addImage(
            imgData,
            'PNG',
            MARGIN_X_MM,
            cursorY,
            CONTENT_WIDTH_MM,
            sliceHeightMm,
            undefined,
            'FAST',
          );
          cursorY += sliceHeightMm + 3;
          hasContentOnCurrentPage = true;
          offsetPx += currentSlicePx;
        }
      }
    }

    const pageCount = doc.getNumberOfPages();
    doc.setFontSize(9);
    doc.setTextColor(100, 110, 105);
    for (let page = 1; page <= pageCount; page++) {
      doc.setPage(page);
      doc.text(`${page} / ${pageCount}`, A4_WIDTH_MM / 2, A4_HEIGHT_MM - 6, {
        align: 'center',
      });
    }

    const fileName = getReportFilename(reportType, snapshot.reportDate);
    doc.save(fileName);
    return fileName;
  } finally {
    root.unmount();
    host.remove();
  }
}
