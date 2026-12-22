import { projectPath } from "../../lib/project-url.js";
import { FolderIcon, PlusIcon } from "lucide-react";
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";

import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "../ui/empty.js";
import { Skeleton } from "../ui/skeleton.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table.js";
import { CreateProjectDialog } from "./create-project-dialog.js";
import { ProjectNameWithAccessIndicator } from "./project-name-with-access-indicator.js";
import type { ProjectRecord } from "../../lib/api.js";
import { getActiveIncidentCount } from "../../lib/project-metrics.js";
import { useDelayedVisibility } from "../../lib/use-delayed-visibility.js";

export function RecentProjectsTable({
  projects
}: {
  projects: ProjectRecord[] | null;
}): JSX.Element {
  const navigate = useNavigate();
  const sortedProjects = useMemo(
    () => projects && [...projects].sort((left, right) => left.name.localeCompare(right.name)),
    [projects]
  );
  const showProjectsLoading = useDelayedVisibility(sortedProjects === null);

  return (
    <div>
      <Card>
        <CardHeader>
          <CardTitle>Projects</CardTitle>
        </CardHeader>
        <CardContent>
          {sortedProjects === null ? (
            showProjectsLoading ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : null
          ) : sortedProjects.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon />
                </EmptyMedia>
                <EmptyTitle>No projects yet</EmptyTitle>
                <EmptyDescription>
                  You haven't created any projects yet. Create one to start collecting debug data.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <CreateProjectDialog
                  trigger={
                    <Button type="button">
                      <PlusIcon data-icon="inline-start" />
                      Create project
                    </Button>
                  }
                />
              </EmptyContent>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead>Environment</TableHead>
                  <TableHead>Active incidents</TableHead>
                  <TableHead>Incidents today</TableHead>
                  <TableHead>Opened this month</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedProjects.map((project) => (
                  <TableRow
                    key={project.project_id}
                    className="cursor-pointer"
                    onClick={() => {
                      void navigate(projectPath(project));
                    }}
                  >
                    <TableCell className="font-medium">
                      <ProjectNameWithAccessIndicator
                        project={project}
                        showAvatar
                        avatarSize="sm"
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{project.slug}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{project.environment_default}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {getActiveIncidentCount(project.metrics).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {project.metrics.attention_incidents_today.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {project.metrics.opened_incidents_month.toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
