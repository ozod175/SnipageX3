import { useEffect, useState, type JSX } from "react";
import { Business, DeleteOutline, ExpandMore, Folder } from "@mui/icons-material";
import { Box, Chip, IconButton, Typography } from "@mui/material";
import type { ModuleGroup, NewContentPreset } from "../../shared/types";
import { useConfirm } from "../hooks/useConfirm";
import { SnippetsUnderModule } from "./ClientesPanel";

export function ModuleGroupsView({ selectedSnippetId, onOpenSnippet, onNewSnippet, onChanged, onMessage }: {
  selectedSnippetId?: string;
  onOpenSnippet: (id: string) => void;
  onNewSnippet: (preset?: NewContentPreset) => void;
  onChanged?: () => void | Promise<void>;
  onMessage: (message: string) => void;
}): JSX.Element {
  const confirm = useConfirm();
  const [groups, setGroups] = useState<ModuleGroup[]>([]);
  const [expandedName, setExpandedName] = useState<string | null>(null);
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);

  const reload = async () => setGroups(await window.snipage.modules.groups());
  useEffect(() => { void reload(); }, []);

  const removeGroup = async (name: string) => {
    try {
      const result = await window.snipage.modules.removeByName(name);
      if (!result.deleted) {
        if (!(await confirm(`"${name}" existe en ${result.clienteCount} cliente(s), con ${result.snippetCount} snippet(s) en total. ¿Eliminarlo de TODOS los clientes? Esta acción no se puede deshacer.`))) return;
        await window.snipage.modules.removeByName(name, true);
      }
      await reload();
      await onChanged?.();
      onMessage("Módulo eliminado de todos los clientes.");
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo eliminar.");
    }
  };

  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
        Agrupado por nombre de módulo — despliega uno para ver en qué clientes está, y cada cliente para ver sus snippets.
      </Typography>
      {groups.map((group) => {
        const isOpen = expandedName === group.name;
        return (
          <Box key={group.name} sx={{ border: "1px solid rgba(148,163,184,.18)", borderRadius: 2, mb: 1, overflow: "hidden" }}>
            <Box
              onClick={() => setExpandedName(isOpen ? null : group.name)}
              sx={{ display: "flex", alignItems: "center", gap: 1, p: 1, cursor: "pointer", "&:hover": { bgcolor: "action.hover" } }}
            >
              <ExpandMore fontSize="small" sx={{ transition: "transform .15s", transform: isOpen ? "rotate(180deg)" : "none" }} />
              <Folder fontSize="small" />
              <Typography sx={{ flex: 1 }} fontWeight={600}>{group.name}</Typography>
              <Chip size="small" label={`${group.instances.length} cliente${group.instances.length === 1 ? "" : "s"}`} />
              <IconButton size="small" color="error" onClick={(event) => { event.stopPropagation(); void removeGroup(group.name); }}><DeleteOutline fontSize="small" /></IconButton>
            </Box>
            {isOpen ? (
              <Box sx={{ px: 2, pb: 1.5, pl: 4 }}>
                {group.instances.map((instance) => {
                  const instOpen = expandedModuleId === instance.moduleId;
                  return (
                    <Box key={instance.moduleId}>
                      <Box
                        onClick={() => setExpandedModuleId(instOpen ? null : instance.moduleId)}
                        sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.5, cursor: "pointer", "&:hover": { bgcolor: "action.hover" }, borderRadius: 1 }}
                      >
                        <ExpandMore fontSize="small" sx={{ transition: "transform .15s", transform: instOpen ? "rotate(180deg)" : "none" }} />
                        <Business fontSize="small" sx={{ color: instance.color }} />
                        <Typography sx={{ flex: 1 }} noWrap>{instance.clienteNombre}</Typography>
                        <Chip size="small" label={instance.snippetCount} />
                      </Box>
                      {instOpen && instance.clienteId ? (
                        <SnippetsUnderModule clienteId={instance.clienteId} moduleId={instance.moduleId} selectedSnippetId={selectedSnippetId} onOpenSnippet={onOpenSnippet} onNewSnippet={onNewSnippet} />
                      ) : null}
                    </Box>
                  );
                })}
              </Box>
            ) : null}
          </Box>
        );
      })}
      {!groups.length ? <Box className="empty-state">Todavía no hay módulos.</Box> : null}
    </Box>
  );
}
