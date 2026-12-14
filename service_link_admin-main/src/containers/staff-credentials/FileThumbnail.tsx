import { FileImageOutlined, FilePdfOutlined, FileTextOutlined } from '@ant-design/icons';
import { Image } from 'antd';
import React from 'react';
import { AttachmentKind, attachmentKindFromName } from './types';

type Props = {
  name?: string;
  url?: string;
  kind?: AttachmentKind;
  size?: 'sm' | 'lg';
};

const FileThumbnail: React.FC<Props> = ({ name, url, kind, size = 'sm' }) => {
  if (!name && !url) return <span>—</span>;
  const resolvedKind = kind || attachmentKindFromName(name);
  const cls = size === 'lg' ? 'scr-thumb scr-thumb--lg' : 'scr-thumb';

  if (url) {
    return (
      <span className={cls} title={name || 'Attachment'}>
        <Image
          src={url}
          alt={name || 'Attachment'}
          width={size === 'lg' ? 96 : 44}
          height={size === 'lg' ? 120 : 56}
          style={{ objectFit: 'cover', borderRadius: 6 }}
          preview={{ src: url }}
        />
      </span>
    );
  }

  return (
    <span className={`${cls} scr-thumb--icon`} title={name || 'Attachment'}>
      {resolvedKind === 'pdf' ? (
        <FilePdfOutlined />
      ) : resolvedKind === 'image' ? (
        <FileImageOutlined />
      ) : (
        <FileTextOutlined />
      )}
    </span>
  );
};

export default FileThumbnail;
