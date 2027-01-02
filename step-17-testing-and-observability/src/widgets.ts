import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { SALES_WIDGET_HTML } from "./generated-widgets";

export const ORDERS_UI_URI = "ui://stockroom/orders.html";
export const SALES_UI_URI = "ui://stockroom/sales-chart.html";
export const ORDER_FORM_UI_URI = "ui://stockroom/order-form.html";
export const TASK_STATUS_UI_URI = "ui://stockroom/task-status.html";
export const DATA_UI_URI = "ui://stockroom/data.html";

export function registerWidgetResources(server: McpServer): void {
  const resources = [
    { name: "OrdersTable", uri: ORDERS_UI_URI },
    { name: "SalesChart", uri: SALES_UI_URI },
    { name: "OrderForm", uri: ORDER_FORM_UI_URI },
    { name: "TaskStatus", uri: TASK_STATUS_UI_URI },
    { name: "DataView", uri: DATA_UI_URI },
  ];
  for (const resource of resources) {
    registerAppResource(server, resource.name, resource.uri, {
      mimeType: RESOURCE_MIME_TYPE,
      description: `Stockroom ${resource.name} React widget.`,
    }, async () => ({
      contents: [{
        uri: resource.uri,
        mimeType: RESOURCE_MIME_TYPE,
        text: SALES_WIDGET_HTML,
      }],
    }));
  }
}
