import { message } from 'antd';

/** Same toast shape as New Reports (`message.success({ content, duration: 4, key })`). */
export function reportSuccess(content: string, key: string) {
  message.success({
    content,
    duration: 4,
    key,
  });
}

export function reportError(content: string, key = 'module-report-error') {
  message.error({
    content,
    duration: 4,
    key,
  });
}
