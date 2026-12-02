import { EventEmitter, type Event } from "vscode";
import { pickModuleForFile } from "./moduleUtils";
import {
  emptyFilters,
  endpointMatchesFilter,
  hasActiveFilters,
  type Endpoint,
  type FilterState,
  type HttpMethod,
  type ModuleInfo,
} from "./types";

export class EndpointStore {
  private readonly endpointsByFile = new Map<string, Endpoint[]>();
  private readonly emitter = new EventEmitter<void>();
  private filtersState: FilterState = emptyFilters();
  private batchDepth = 0;
  private batchDirty = false;

  readonly onDidChange: Event<void> = this.emitter.event;

  get filters(): FilterState {
    return this.filtersState;
  }

  beginBatch(): void {
    this.batchDepth += 1;
  }

  endBatch(): void {
    this.batchDepth = Math.max(0, this.batchDepth - 1);
    if (this.batchDepth === 0 && this.batchDirty) {
      this.batchDirty = false;
      this.emitter.fire();
    }
  }

  replaceFile(fileFsPath: string, endpoints: Endpoint[]): void {
    const key = fileFsPath.replace(/\\/g, "/");
    if (endpoints.length === 0) {
      this.endpointsByFile.delete(key);
    } else {
      this.endpointsByFile.set(key, endpoints);
    }
    this.emit();
  }

  removeFile(fileFsPath: string): void {
    const key = fileFsPath.replace(/\\/g, "/");
    if (this.endpointsByFile.delete(key)) {
      this.emit();
    }
  }

  clear(): void {
    if (this.endpointsByFile.size === 0) {
      return;
    }
    this.endpointsByFile.clear();
    this.emit();
  }

  setQuery(query: string): void {
    this.filtersState = { ...this.filtersState, query };
    this.emit();
  }

  setMethodFilter(methods: HttpMethod[]): void {
    this.filtersState = { ...this.filtersState, methods };
    this.emit();
  }

  setModuleFilter(modules: string[]): void {
    this.filtersState = { ...this.filtersState, modules };
    this.emit();
  }

  setControllerFilter(controllers: string[]): void {
    this.filtersState = { ...this.filtersState, controllers };
    this.emit();
  }

  clearFilters(): void {
    this.filtersState = emptyFilters();
    this.emit();
  }

  hasActiveFilters(): boolean {
    return hasActiveFilters(this.filtersState);
  }

  all(): Endpoint[] {
    const result: Endpoint[] = [];
    for (const list of this.endpointsByFile.values()) {
      result.push(...list);
    }
    return result;
  }

  filtered(): Endpoint[] {
    const filters = this.filtersState;
    if (!hasActiveFilters(filters)) {
      return this.all();
    }
    return this.all().filter((endpoint) => endpointMatchesFilter(endpoint, filters));
  }

  reassignModules(modules: ModuleInfo[], fallbackName: (fileFsPath: string) => string): void {
    for (const [file, list] of this.endpointsByFile) {
      const module = pickModuleForFile(file, modules);
      for (const endpoint of list) {
        endpoint.moduleName = module?.name ?? fallbackName(file);
        endpoint.moduleRoot = module?.rootPath ?? endpoint.moduleRoot;
      }
    }
    this.emit();
  }

  private emit(): void {
    if (this.batchDepth > 0) {
      this.batchDirty = true;
      return;
    }
    this.emitter.fire();
  }
}
