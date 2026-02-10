"use client";

import { useState, useRef, useEffect, useCallback, useId } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import IconButton from "@mui/material/IconButton";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import Alert from "@mui/material/Alert";
import CircularProgress from "@mui/material/CircularProgress";
import Stack from "@mui/material/Stack";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import InsertDriveFileIcon from "@mui/icons-material/InsertDriveFile";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import DownloadIcon from "@mui/icons-material/Download";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import { SiGoogledocs } from "@icons-pack/react-simple-icons";

const STORAGE_KEY = "tab-remover-tabs";

const PAGE_SIZES = [
  { value: "original", label: "Original (no change)" },
  { value: "a3", label: "A3 (297 x 420 mm)" },
  { value: "a4", label: "A4 (210 x 297 mm)" },
  { value: "a5", label: "A5 (148 x 210 mm)" },
  { value: "letter", label: "Letter (8.5 x 11 in)" },
  { value: "legal", label: "Legal (8.5 x 14 in)" },
  { value: "long", label: "Long / Folio (8.5 x 13 in)" },
  { value: "tabloid", label: "Tabloid (11 x 17 in)" },
  { value: "executive", label: "Executive (7.25 x 10.5 in)" },
  { value: "b4", label: "B4 (250 x 353 mm)" },
  { value: "b5", label: "B5 (176 x 250 mm)" },
];

function ResultAlert({
  result,
}: {
  result: { message: string; type: "success" | "error" } | null;
}) {
  if (!result) return null;
  return (
    <Alert
      severity={result.type === "success" ? "success" : "error"}
      sx={{ borderRadius: 1 }}
    >
      {result.message}
    </Alert>
  );
}

function InvalidFileModal({
  open,
  fileName,
  onClose,
}: {
  open: boolean;
  fileName: string;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <ErrorOutlineIcon sx={{ color: "#d93025" }} />
        Invalid file type
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="#5f6368">
          <strong>{fileName}</strong> is not a PDF file. Only{" "}
          <strong>.pdf</strong> files are accepted.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button
          onClick={onClose}
          variant="contained"
          disableElevation
          sx={{
            bgcolor: "#1a73e8",
            textTransform: "none",
            "&:hover": { bgcolor: "#1765cc" },
          }}
        >
          OK
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function loadTabs(): string[] {
  if (typeof window === "undefined") return [""];
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [""];
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [tabs, setTabs] = useState<string[]>([""]);
  const [pageSize, setPageSize] = useState("original");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);
  const [invalidFile, setInvalidFile] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileInputId = useId();

  // Load tabs from localStorage on mount
  useEffect(() => {
    setTabs(loadTabs());
  }, []);

  // Persist tabs to localStorage
  const saveTabs = useCallback((newTabs: string[]) => {
    setTabs(newTabs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newTabs));
    } catch {}
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.type === "application/pdf") {
      setFile(selected);
      setResult(null);
    } else {
      setInvalidFile(selected.name);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files[0];
    if (!dropped) return;
    if (dropped.type === "application/pdf") {
      setFile(dropped);
      setResult(null);
    } else {
      setInvalidFile(dropped.name);
    }
  };

  const addTab = () => {
    saveTabs([...tabs, ""]);
  };

  const removeTab = (index: number) => {
    if (tabs.length === 1) return;
    saveTabs(tabs.filter((_, i) => i !== index));
  };

  const updateTab = (index: number, value: string) => {
    const updated = [...tabs];
    updated[index] = value;
    saveTabs(updated);
  };

  const handleSubmit = async () => {
    if (!file) return;

    const filledTabs = tabs.filter((t) => t.trim().length > 0);
    if (filledTabs.length === 0) {
      setResult({ message: "Enter at least one tab text.", type: "error" });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("pdf", file);
      formData.append("tabs", JSON.stringify(filledTabs));
      formData.append("pageSize", pageSize);

      const response = await fetch("/api/remove-tabs", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        setResult({ message: error.error, type: "error" });
        return;
      }

      const pagesRemoved = response.headers.get("X-Pages-Removed") || "0";
      const pagesTotal = response.headers.get("X-Pages-Total") || "?";

      if (pagesRemoved === "0" && pageSize === "original") {
        setResult({
          message: "No matching tab pages found. Nothing was removed.",
          type: "error",
        });
        return;
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cleaned_${file.name}`;
      a.click();
      URL.revokeObjectURL(url);

      const resizedText =
        pageSize !== "original"
          ? ` Resized to ${PAGE_SIZES.find((s) => s.value === pageSize)?.label || pageSize}.`
          : "";
      setResult({
        message: `Removed ${pagesRemoved} tab page(s) out of ${pagesTotal} total. New total: ${Number(pagesTotal) - Number(pagesRemoved)} pages.${resizedText}`,
        type: "success",
      });
    } catch {
      setResult({ message: "Something went wrong. Try again.", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: "#f8f9fa",
        display: "flex",
        justifyContent: "center",
        px: { xs: 0, sm: 3 },
        py: { xs: 0, sm: 8 },
      }}
    >
      <Box sx={{ width: "100%", maxWidth: 560 }}>
        {/* Header */}
        <Stack
          direction="row"
          spacing={2}
          alignItems="center"
          sx={{ mb: { xs: 0, sm: 4 }, px: { xs: 2, sm: 0 }, pt: { xs: 3, sm: 0 }, pb: { xs: 2, sm: 0 } }}
        >
          <SiGoogledocs size={36} color="#4285f4" />
          <Box>
            <Typography
              variant="h5"
              fontWeight={500}
              color="#202124"
              sx={{ fontSize: { xs: "1.2rem", sm: "1.5rem" } }}
            >
              Google Docs Tab Remover
            </Typography>
            <Typography variant="body2" color="#5f6368">
              Remove tab/separator pages from your PDF
            </Typography>
          </Box>
        </Stack>

        <Card
          variant="outlined"
          sx={{
            borderColor: "#dadce0",
            borderRadius: { xs: 0, sm: 2 },
            border: { xs: "none", sm: "1px solid #dadce0" },
            borderTop: { xs: "1px solid #dadce0", sm: "1px solid #dadce0" },
          }}
        >
          <CardContent
            sx={{
              p: { xs: 2, sm: 4 },
              "&:last-child": { pb: { xs: 2, sm: 4 } },
            }}
          >
            <Stack spacing={4}>
              {/* File Upload */}
              <Box
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                sx={{
                  border: "2px dashed",
                  borderColor: file ? "#4285f4" : "#dadce0",
                  borderRadius: 2,
                  bgcolor: file ? "#e8f0fe" : "#f8f9fa",
                  py: { xs: 4, sm: 6 },
                  px: { xs: 2, sm: 4 },
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  cursor: "pointer",
                  transition: "all 0.2s",
                  "&:hover": {
                    borderColor: "#4285f4",
                    bgcolor: "#e8f0fe",
                  },
                }}
              >
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  name="pdf-upload"
                  type="file"
                  accept=".pdf"
                  onChange={handleFileChange}
                  hidden
                />
                {file ? (
                  <>
                    <InsertDriveFileIcon
                      sx={{ fontSize: 36, color: "#4285f4", mb: 1 }}
                    />
                    <Typography
                      variant="body2"
                      fontWeight={500}
                      color="#4285f4"
                      sx={{
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        textAlign: "center",
                      }}
                    >
                      {file.name}
                    </Typography>
                    <Typography variant="caption" color="#5f6368" sx={{ mt: 1 }}>
                      Click to change file
                    </Typography>
                  </>
                ) : (
                  <>
                    <UploadFileIcon
                      sx={{ fontSize: 36, color: "#5f6368", mb: 1 }}
                    />
                    <Typography variant="body2" fontWeight={500} color="#202124">
                      Click or drop a PDF here
                    </Typography>
                    <Typography variant="caption" color="#5f6368" sx={{ mt: 1 }}>
                      PDF files only
                    </Typography>
                  </>
                )}
              </Box>

              {/* Tab Inputs */}
              <Box>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ mb: 2 }}
                >
                  <Typography variant="body2" fontWeight={500} color="#202124">
                    Tab texts to remove
                  </Typography>
                  <Button
                    size="small"
                    startIcon={<AddIcon />}
                    onClick={addTab}
                    sx={{
                      textTransform: "none",
                      color: "#1a73e8",
                      "&:hover": { bgcolor: "#e8f0fe" },
                    }}
                  >
                    Add
                  </Button>
                </Stack>

                <Stack spacing={1.5}>
                  {tabs.map((tab, index) => (
                    <Stack key={index} direction="row" spacing={1} alignItems="center">
                      <TextField
                        fullWidth
                        size="small"
                        value={tab}
                        onChange={(e) => updateTab(index, e.target.value)}
                        placeholder={`e.g. Chapter ${index + 1}`}
                        sx={{
                          "& .MuiOutlinedInput-root": {
                            borderRadius: 1,
                            "&:hover fieldset": { borderColor: "#4285f4" },
                            "&.Mui-focused fieldset": { borderColor: "#1a73e8" },
                          },
                        }}
                      />
                      {tabs.length > 1 && (
                        <IconButton
                          size="small"
                          onClick={() => removeTab(index)}
                          sx={{
                            color: "#5f6368",
                            "&:hover": { color: "#d93025", bgcolor: "#fce8e6" },
                          }}
                        >
                          <CloseIcon fontSize="small" />
                        </IconButton>
                      )}
                    </Stack>
                  ))}
                </Stack>
              </Box>

              {/* Page Size */}
              <FormControl fullWidth size="small">
                <InputLabel
                  id="page-size-label"
                  sx={{
                    "&.Mui-focused": { color: "#1a73e8" },
                  }}
                >
                  Page size
                </InputLabel>
                <Select
                  labelId="page-size-label"
                  value={pageSize}
                  label="Page size"
                  onChange={(e) => setPageSize(e.target.value)}
                  sx={{
                    borderRadius: 1,
                    "&:hover .MuiOutlinedInput-notchedOutline": {
                      borderColor: "#4285f4",
                    },
                    "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                      borderColor: "#1a73e8",
                    },
                  }}
                >
                  {PAGE_SIZES.map((size) => (
                    <MenuItem key={size.value} value={size.value}>
                      {size.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {/* Submit */}
              <Button
                fullWidth
                variant="contained"
                disableElevation
                disabled={!file || loading}
                onClick={handleSubmit}
                startIcon={
                  loading ? (
                    <CircularProgress size={18} color="inherit" />
                  ) : (
                    <DownloadIcon />
                  )
                }
                sx={{
                  bgcolor: "#1a73e8",
                  textTransform: "none",
                  fontWeight: 500,
                  py: 1.2,
                  borderRadius: 1,
                  "&:hover": { bgcolor: "#1765cc" },
                  "&.Mui-disabled": { bgcolor: "#dadce0", color: "#80868b" },
                }}
              >
                {loading ? "Processing..." : "Remove Tabs & Download"}
              </Button>

              {/* Result */}
              <ResultAlert result={result} />
            </Stack>
          </CardContent>
        </Card>
      </Box>

      <InvalidFileModal
        open={!!invalidFile}
        fileName={invalidFile || ""}
        onClose={() => setInvalidFile(null)}
      />
    </Box>
  );
}
