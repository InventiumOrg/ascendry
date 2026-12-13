import React, { ReactNode } from "react";

// Props for Table
interface TableProps {
  children: ReactNode; // Table content (thead, tbody, etc.)
  className?: string; // Optional className for styling
}

// Props for TableHeader
interface TableHeaderProps {
  children: ReactNode; // Header row(s)
  className?: string; // Optional className for styling
}

// Props for TableBody
interface TableBodyProps {
  children: ReactNode; // Body row(s)
  className?: string; // Optional className for styling
}

// Props for TableRow
interface TableRowProps {
  children: ReactNode; // Cells (th or td)
  className?: string; // Optional className for styling
}

// Props for TableCell
interface TableCellProps {
  children: ReactNode; // Cell content
  isHeader?: boolean; // If true, renders as <th>, otherwise <td>
  className?: string; // Optional className for styling
  colSpan?: number; // Span for empty/summary rows
  rowSpan?: number;
}

// Table Component
const Table: React.FC<TableProps> = ({ children, className }) => {
  return (
    <table className={`min-w-full tabular ${className ?? ""}`}>{children}</table>
  );
};

// TableHeader Component
const TableHeader: React.FC<TableHeaderProps> = ({ children, className }) => {
  return (
    <thead className={`border-b border-gray-900 dark:border-gray-200 ${className ?? ""}`}>
      {children}
    </thead>
  );
};

// TableBody Component
const TableBody: React.FC<TableBodyProps> = ({ children, className }) => {
  return <tbody className={className}>{children}</tbody>;
};

// TableRow Component
const TableRow: React.FC<TableRowProps> = ({ children, className }) => {
  return <tr className={className}>{children}</tr>;
};

// TableCell Component
const TableCell: React.FC<TableCellProps> = ({
  children,
  isHeader = false,
  className,
  colSpan,
  rowSpan,
}) => {
  const CellTag = isHeader ? "th" : "td";
  // A header is a quiet label in the same face as the rows beneath it. It used
  // to be 9px tracked uppercase mono, which reads as a printed column heading
  // rather than part of a working table, and at 9px it was barely legible.
  const voice = isHeader
    ? "text-[12.5px] font-medium text-gray-500 dark:text-gray-400"
    : "";
  return (
    <CellTag
      className={`${voice} ${className ?? ""}`}
      scope={isHeader ? "col" : undefined}
      colSpan={colSpan}
      rowSpan={rowSpan}
    >
      {children}
    </CellTag>
  );
};

export { Table, TableHeader, TableBody, TableRow, TableCell };
