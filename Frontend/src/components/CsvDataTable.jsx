import { useMemo } from 'react';
import Papa from 'papaparse';
import DataTable, { createTheme } from 'react-data-table-component';
import { FileDownloadButton } from './FileDownloadButton';
import { escapeXml } from '../utils/escapeXml';

createTheme('dark', {
  text: { primary: '#e5e7eb', secondary: '#9ca3af' },
  background: { default: '#1a1a1a' },
  context: { background: '#cb4b16', text: '#FFFFFF' },
  divider: { default: '#374151' },
  action: { button: 'rgba(0,0,0,.54)', hover: 'rgba(0,0,0,.08)', disabled: 'rgba(0,0,0,.12)' },
}, 'dark');

export default function CsvDataTable({ csvString }) {
  const { data, columns } = useMemo(() => {
    let parsedData = [];
    let parsedColumns = [];
    try {
      Papa.parse(csvString, {
        header: true,
        skipEmptyLines: true,
        complete: (result) => {
          if (result.data && result.data.length > 0) {
            parsedData = result.data;
            parsedColumns = Object.keys(result.data[0]).map(key => ({
              name: key,
              selector: row => row[key],
              sortable: true,
              wrap: true,
            }));
          }
        }
      });
    } catch (e) {
      console.error('CSV parse error', e);
    }
    return { data: parsedData, columns: parsedColumns };
  }, [csvString]);

  // Generate different format contents
  const csvContent = data.length > 0 ? Papa.unparse(data) : csvString;
  const jsonContent = data.length > 0 ? JSON.stringify(data, null, 2) : csvString;
  const xmlContent = data.length > 0 ? convertCsvToXml(data) : csvString;

  if (!data || data.length === 0) return <div className="text-gray-400 text-sm p-4">Parsing CSV data...</div>;

  return (
    <div className="my-4 border border-gray-600 rounded-xl overflow-hidden">
      <div className="bg-gray-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-300">📊 Data Grid</span>
        <div className="flex items-center gap-2">
          <FileDownloadButton
            filename="data.csv"
            type="text/csv"
            content={csvContent}
            description="Comma-separated values"
            size={new Blob([csvContent]).size}
          />
          <FileDownloadButton
            filename="data.json"
            type="application/json"
            content={jsonContent}
            description="JavaScript Object Notation"
            size={new Blob([jsonContent]).size}
          />
          <FileDownloadButton
            filename="data.xml"
            type="application/xml"
            content={xmlContent}
            description="eXtensible Markup Language"
            size={new Blob([xmlContent]).size}
          />
        </div>
      </div>
      <div className="bg-[#1a1a1a]">
        <DataTable
          columns={columns}
          data={data}
          pagination
          theme="dark"
          customStyles={{
            headRow: { style: { backgroundColor: '#1f2937', color: '#f3f4f6', fontWeight: 'bold', borderBottom: '1px solid #374151' } },
            cells: { style: { color: '#d1d5db' } },
            pagination: { style: { backgroundColor: '#1a1a1a', color: '#d1d5db', borderTop: '1px solid #374151' } }
          }}
          paginationPerPage={5}
          paginationRowsPerPageOptions={[5, 10, 20]}
        />
      </div>
    </div>
  );
}

// Helper to convert CSV data to XML
const convertCsvToXml = (data) => {
  if (!data || data.length === 0) return '<?xml version="1.0"?><root/>';
  const headers = Object.keys(data[0]);
  const rows = data.map(row => {
    const cols = headers.map(h => `<${h}>${escapeXml(String(row[h] || ''))}</${h}>`).join('');
    return `<row>${cols}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><root>${rows}</root>`;
};
