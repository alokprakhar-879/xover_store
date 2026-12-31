import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { InvoicePayload } from "@/types/database";
import { formatDateIN, formatTimeIN } from "@/lib/utils";

function formatMoneyPdf(val: number): string {
  return `Rs. ${Number(val ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function generateInvoicePdf(invoice: InvoicePayload, mode: "a4" | "thermal" = "a4") {
  if (mode === "thermal") {
    const doc = new jsPDF({ unit: "mm", format: [80, 220] });
    let y = 8;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(invoice.business.business_name, 40, y, { align: "center" });
    y += 5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    if (invoice.business.business_address) {
      const lines = doc.splitTextToSize(invoice.business.business_address, 68);
      doc.text(lines, 40, y, { align: "center" });
      y += lines.length * 3.5;
    }
    if (invoice.business.phone) {
      doc.text(`Ph: ${invoice.business.phone}`, 40, y, { align: "center" });
      y += 3.5;
    }
    if (invoice.business.gst_enabled && invoice.business.gstin) {
      doc.text(`GSTIN: ${invoice.business.gstin}`, 40, y, { align: "center" });
      y += 3.5;
    }

    doc.setLineDashPattern([1, 1], 0);
    doc.line(4, y + 1, 76, y + 1);
    y += 5;

    doc.setFont("helvetica", "bold");
    doc.text(invoice.invoice_type === "PROVISIONAL" ? "PROVISIONAL RECEIPT" : "TAX / RETAIL INVOICE", 40, y, {
      align: "center",
    });
    y += 4.5;

    doc.setFont("helvetica", "normal");
    doc.text(`Invoice: ${invoice.invoice_number}`, 4, y);
    y += 3.5;
    doc.text(`Date: ${formatDateIN(invoice.issued_at)}  ${formatTimeIN(invoice.issued_at)}`, 4, y);
    y += 3.5;
    doc.text(`School: ${invoice.customer.school_name}`, 4, y);
    y += 3.5;
    if (invoice.customer.customer_name) {
      doc.text(`Customer: ${invoice.customer.customer_name}`, 4, y);
      y += 3.5;
    }
    if (invoice.customer.student_name) {
      doc.text(
        `Student: ${invoice.customer.student_name}${invoice.customer.student_class ? ` (${invoice.customer.student_class})` : ""}`,
        4,
        y
      );
      y += 3.5;
    }

    doc.line(4, y + 1, 76, y + 1);
    y += 5;

    doc.setFont("helvetica", "bold");
    doc.text("Item", 4, y);
    doc.text("Qty", 45, y, { align: "right" });
    doc.text("Rate", 58, y, { align: "right" });
    doc.text("Amt", 76, y, { align: "right" });
    y += 3;
    doc.line(4, y, 76, y);
    y += 4;

    doc.setFont("helvetica", "normal");
    invoice.items.forEach((item) => {
      const label = `${item.product_name} (${item.size_label})`;
      const wrapped = doc.splitTextToSize(label, 38);
      doc.text(wrapped, 4, y);
      doc.text(String(item.quantity), 45, y, { align: "right" });
      doc.text(String(item.unit_price), 58, y, { align: "right" });
      doc.text(String(item.line_total), 76, y, { align: "right" });
      y += Math.max(wrapped.length * 3.5, 4.2);
    });

    doc.line(4, y, 76, y);
    y += 4;

    const addRow = (lbl: string, val: string, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.text(lbl, 4, y);
      doc.text(val, 76, y, { align: "right" });
      y += 4;
    };

    addRow("Subtotal", formatMoneyPdf(invoice.totals.subtotal));
    if (invoice.totals.discount_amount > 0) {
      addRow("Discount", `- ${formatMoneyPdf(invoice.totals.discount_amount)}`);
    }
    if (invoice.totals.tax_amount > 0) {
      addRow("GST / Tax", formatMoneyPdf(invoice.totals.tax_amount));
    }
    addRow("GRAND TOTAL", formatMoneyPdf(invoice.totals.grand_total), true);
    addRow("Paid", formatMoneyPdf(invoice.totals.amount_paid));
    if (invoice.totals.change_returned > 0) {
      addRow("Change Returned", formatMoneyPdf(invoice.totals.change_returned));
    }
    if (invoice.totals.balance_due > 0) {
      addRow("Balance Due", formatMoneyPdf(invoice.totals.balance_due), true);
    }

    y += 1;
    doc.text(`Mode: ${invoice.payment_method} | Status: ${invoice.payment_status}`, 4, y);
    y += 3.5;
    if (invoice.upi_reference_utr) {
      doc.text(`UTR: ${invoice.upi_reference_utr}`, 4, y);
      y += 3.5;
    }

    y += 4;
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7);
    doc.text(invoice.business.footer_text, 40, y, { align: "center" });

    doc.save(`${invoice.invoice_number}-thermal.pdf`);
    return;
  }

  // A4 Professional Invoice
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // Navy header bar
  doc.setFillColor(15, 32, 66);
  doc.rect(0, 0, 210, 32, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(invoice.business.business_name, 14, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  if (invoice.business.business_address) {
    doc.text(invoice.business.business_address, 14, 21);
  }
  const contactLine = [
    invoice.business.phone ? `Phone: ${invoice.business.phone}` : "",
    invoice.business.email ? `Email: ${invoice.business.email}` : "",
    invoice.business.gst_enabled && invoice.business.gstin ? `GSTIN: ${invoice.business.gstin}` : "",
  ]
    .filter(Boolean)
    .join("  |  ");
  if (contactLine) {
    doc.text(contactLine, 14, 26);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(invoice.invoice_type === "PROVISIONAL" ? "PROVISIONAL RECEIPT" : "INVOICE", 196, 15, {
    align: "right",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(invoice.invoice_number, 196, 21, { align: "right" });
  doc.text(`Status: ${invoice.payment_status.replaceAll("_", " ")}`, 196, 26, { align: "right" });

  // Metadata cards
  doc.setTextColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 38, 90, 28, 2, 2, "F");
  doc.roundedRect(108, 38, 88, 28, 2, 2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("BILL DETAILS", 18, 44);
  doc.text("SCHOOL & CUSTOMER", 112, 44);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Date: ${formatDateIN(invoice.issued_at)}`, 18, 50);
  doc.text(`Time: ${formatTimeIN(invoice.issued_at)}`, 18, 55);
  doc.text(`Payment Method: ${invoice.payment_method}`, 18, 60);
  if (invoice.upi_reference_utr) {
    doc.text(`UTR Ref: ${invoice.upi_reference_utr}`, 60, 60);
  }

  doc.setFont("helvetica", "bold");
  doc.text(invoice.customer.school_name, 112, 50);
  doc.setFont("helvetica", "normal");
  doc.text(`Customer: ${invoice.customer.customer_name || "Walk-in Customer"}`, 112, 55);
  const studentMeta = [
    invoice.customer.customer_mobile ? `Ph: ${invoice.customer.customer_mobile}` : "",
    invoice.customer.student_name ? `Student: ${invoice.customer.student_name}` : "",
    invoice.customer.student_class ? `Class: ${invoice.customer.student_class}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  if (studentMeta) {
    doc.setFontSize(8);
    doc.text(studentMeta, 112, 60);
  }

  // Product Table
  autoTable(doc, {
    startY: 73,
    head: [["#", "Product", "Size", "Colour", "Qty", "Unit Price", "Total"]],
    body: invoice.items.map((item, idx) => [
      idx + 1,
      item.product_name,
      item.size_label,
      item.color || "Standard",
      item.quantity,
      formatMoneyPdf(item.unit_price),
      formatMoneyPdf(item.line_total),
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [15, 32, 66], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      4: { halign: "right", cellWidth: 15 },
      5: { halign: "right", cellWidth: 30 },
      6: { halign: "right", cellWidth: 32 },
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120) + 8;

  // Totals box
  const boxX = 122;
  const boxW = 74;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(boxX, finalY, boxW, 44, 2, 2, "F");

  let ty = finalY + 7;
  const totRow = (lbl: string, val: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 10 : 9);
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(lbl, boxX + 4, ty);
    doc.setTextColor(15, 23, 42);
    doc.text(val, boxX + boxW - 4, ty, { align: "right" });
    ty += 6;
  };

  totRow("Subtotal", formatMoneyPdf(invoice.totals.subtotal));
  if (invoice.totals.discount_amount > 0) {
    totRow("Discount", `- ${formatMoneyPdf(invoice.totals.discount_amount)}`);
  }
  if (invoice.totals.tax_amount > 0) {
    totRow("Tax / GST", formatMoneyPdf(invoice.totals.tax_amount));
  }
  totRow("Grand Total", formatMoneyPdf(invoice.totals.grand_total), true);
  totRow("Amount Received", formatMoneyPdf(invoice.totals.amount_paid));
  if (invoice.totals.change_returned > 0) {
    totRow("Change Returned", formatMoneyPdf(invoice.totals.change_returned));
  }
  if (invoice.totals.balance_due > 0) {
    totRow("Balance Due", formatMoneyPdf(invoice.totals.balance_due), true);
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 275, 196, 275);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(invoice.business.footer_text, 105, 282, { align: "center" });

  doc.save(`${invoice.invoice_number}.pdf`);
}
