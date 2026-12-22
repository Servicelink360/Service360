import { CameraOutlined, CopyOutlined, DeleteOutlined, MobileOutlined, CloudOutlined, MoreOutlined } from '@ant-design/icons';
import Layout from '@app/components/layout/Layout';
import endPoint from '@app/constants/endPoint';
import serviceType from '@app/constants/serviceType';
import { userType } from '@app/constants/statusUser';
import { callAPIAsync } from '@app/library/helpers/api';
import { saveCapturedPhotoInApp, type CameraSaveTarget } from '@app/library/helpers/field-camera';
import { deletePhonePhoto, listPhonePhotos } from '@app/library/helpers/phone-photos';
import { Dropdown, Empty, Image, Menu, message, Popconfirm, Spin } from 'antd';
import { copyFileToLibrary, extensionFromBlob, fetchAuthorizedBlob, librarySafeFileName } from '@app/library/helpers/copyToLibrary';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import CameraSaveChoice from './CameraSaveChoice';
import PhoneCamera from './PhoneCamera';
import { beginPhoneLocation, primeShutter, requestPhoneCamera } from '@app/library/helpers/phone-shot';
import '../assets/asset-register.css';
import './field-photos.css';

type FieldPhoto = {
  id: number;
  url: string;
  address: string;
  createdAt: string;
  userId: number;
  takenBy?: string;
};

type LocalPhoto = {
  id: string;
  url: string;
  createdAt: string;
};

type GalleryTab = 'app' | 'phone';

function formatSydney(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Sydney' });
}

function splitAddressStamp(raw?: string): { street: string; coords: string } {
  const text = String(raw || '').trim();
  if (!text) return { street: '', coords: '' };
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const last = lines[lines.length - 1];
    if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(last)) {
      return { street: lines.slice(0, -1).join(', '), coords: last };
    }
  }
  const match = text.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
  if (match) {
    return {
      street: text.slice(0, match.index).replace(/[,\s]+$/, '').trim(),
      coords: `${match[1]}, ${match[2]}`,
    };
  }
  return { street: text, coords: '' };
}

function isSameSydneyDay(iso: string, now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Sydney',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Sydney',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return day === today;
}

async function copyPhotoToLibrary(options: { url: string; when: string; name?: string; photoId?: number }) {
  const hide = message.loading('Copying to Library…', 0);
  try {
    if (options.photoId) {
      const res: any = await callAPIAsync(serviceType.COMMON, 'v1/library/from-field-photo', 'POST', {
        photoId: options.photoId,
      });
      if (res?.code !== 1) throw new Error(res?.message || 'Could not copy to Library');
      const uploaded = res.data?.uploaded?.[0];
      message.success(`Copied to Library / Camera / ${uploaded?.name || 'photo'}`);
      return;
    }
    const blob = await fetchAuthorizedBlob(options.url);
    const ext = extensionFromBlob(blob, /\.png(\?|$)/i.test(options.url) ? 'png' : 'jpg');
    const stamp = String(options.when || '').replace(/[/:]/g, '-');
    const copied = await copyFileToLibrary({
      blob,
      fileName: librarySafeFileName(['Camera', options.name, stamp].filter(Boolean).join(' '), ext),
      folderName: 'Camera',
    });
    message.success(`Copied to Library / ${copied.folderName} / ${copied.fileName}`);
  } catch (error: any) {
    message.error(error?.message || 'Could not copy to Library');
  } finally {
    hide();
  }
}

function PhotoCard({
  url,
  name,
  when,
  address,
  photoId,
  canCopyToLibrary,
  onDelete,
}: {
  url: string;
  name?: string;
  when: string;
  address?: string;
  photoId?: number;
  canCopyToLibrary?: boolean;
  onDelete: () => void;
}) {
  const { street, coords } = splitAddressStamp(address);
  const moreItems = [
    ...(canCopyToLibrary
      ? [
          <Menu.Item
            key="copy-library"
            icon={<CopyOutlined />}
            onClick={() => void copyPhotoToLibrary({ url, when, name, photoId })}
          >
            Copy to Library
          </Menu.Item>,
        ]
      : []),
    <Menu.Item key="delete" icon={<DeleteOutlined />} danger>
      <Popconfirm title="Delete this photo?" okText="Delete" cancelText="Cancel" onConfirm={onDelete}>
        <span>Delete</span>
      </Popconfirm>
    </Menu.Item>,
  ];
  return (
    <article className="fp-card">
      <div className="fp-card__media">
        <Image
          src={url}
          alt=""
          wrapperStyle={{ display: 'block', width: '100%', height: 200 }}
          style={{ display: 'block', width: '100%', height: 200, objectFit: 'cover', objectPosition: 'center' }}
        />
      </div>
      <div className="fp-card__body">
        <div className="fp-card__meta">
          {name ? <div className="fp-card__title">{name}</div> : null}
          {when ? <div className="fp-card__line">{when}</div> : null}
          {street ? <div className="fp-card__line">{street}</div> : null}
          {coords ? <div className="fp-card__coords">{coords}</div> : null}
        </div>
        <Dropdown
          overlay={<Menu>{moreItems}</Menu>}
          trigger={['click']}
          placement="bottomRight"
          getPopupContainer={() => document.body}
        >
          <button type="button" className="fp-card__more" aria-label="More actions" title="More">
            <MoreOutlined />
          </button>
        </Dropdown>
      </div>
    </article>
  );
}

const FieldPhotosPage: React.FC = () => {
  const location = useLocation();
  const profileRaw = localStorage.getItem('profile');
  const profile = profileRaw ? JSON.parse(profileRaw) : null;
  const profileType = profile ? +profile.type : 0;
  const isAdmin = profileType === userType.ADMIN;
  const allowed = profileType === userType.ADMIN || profileType === userType.STAFF;

  const appCameraRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<FieldPhoto[]>([]);
  const [phonePhotos, setPhonePhotos] = useState<LocalPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneSave, setPhoneSave] = useState<CameraSaveTarget>('phone');
  const [phoneRequest, setPhoneRequest] = useState<Promise<MediaStream> | null>(null);
  const [galleryTab, setGalleryTab] = useState<GalleryTab>('app');

  const load = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    const res = await callAPIAsync(serviceType.COMMON, endPoint.FIELD_PHOTOS, 'GET', null);
    if (res?.code === 1) setPhotos(res.data || []);
    else message.error(res?.message || 'Could not load photos');
    setLoading(false);
  }, [allowed]);

  useEffect(() => {
    void load();
  }, [load, location.key]);

  useEffect(() => {
    const urls: string[] = [];
    void listPhonePhotos()
      .then((rows) => {
        const next = rows.map((row) => {
          const url = URL.createObjectURL(row.blob);
          urls.push(url);
          return { id: row.id, url, createdAt: row.createdAt };
        });
        setPhonePhotos((prev) => {
          const ids = new Set(next.map((photo) => photo.id));
          return [...prev.filter((photo) => !ids.has(photo.id)), ...next];
        });
      })
      .catch(() => undefined);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const openPhoneCamera = (target: CameraSaveTarget) => {
    beginPhoneLocation();
    if (!navigator.mediaDevices?.getUserMedia) {
      if (target === 'app') {
        appCameraRef.current?.click();
        return;
      }
      message.error('This phone browser cannot open the camera.');
      return;
    }
    primeShutter();
    const pending = requestPhoneCamera('environment');
    setPhoneSave(target);
    setPhoneRequest(pending);
    setPhoneOpen(true);
  };

  useEffect(() => {
    if (new URLSearchParams(location.search).get('camera') === 'phone') openPhoneCamera('phone');
  }, [location.search]);

  const chooseTarget = (next: CameraSaveTarget) => {
    setChoiceOpen(false);
    openPhoneCamera(next);
  };

  const saveInApp = async (file: File) => {
    const saved = await saveCapturedPhotoInApp(file);
    setPhotos((prev) => [{ ...saved, takenBy: profile?.fullName || profile?.username || '' }, ...prev]);
    setGalleryTab('app');
  };

  const removePhoto = async (id: number) => {
    const res = await callAPIAsync(serviceType.COMMON, endPoint.FIELD_PHOTOS, 'DELETE', { id });
    if (res?.code !== 1) {
      message.error(res?.message || 'Could not delete the photo');
      return;
    }
    setPhotos((prev) => prev.filter((photo) => photo.id !== id));
  };

  const removePhone = async (id: string) => {
    await deletePhonePhoto(id);
    setPhonePhotos((prev) => {
      const found = prev.find((photo) => photo.id === id);
      if (found) URL.revokeObjectURL(found.url);
      return prev.filter((photo) => photo.id !== id);
    });
  };

  const todayCount = useMemo(
    () => photos.filter((photo) => photo.createdAt && isSameSydneyDay(photo.createdAt)).length,
    [photos],
  );

  const withLocationCount = useMemo(
    () => photos.filter((photo) => splitAddressStamp(photo.address).coords).length,
    [photos],
  );

  const metrics: [string, number, string][] = [
    ['In the app', photos.length, ''],
    ['On this phone', phonePhotos.length, 'blue'],
    ['Taken today', todayCount, 'amber'],
    ['With GPS', withLocationCount, ''],
  ];

  return (
    <Layout title="Camera">
      <div className="ast-page">
        <header className="ast-heading">
          <div>
            <h1>Camera</h1>
            <p>Take stamped site photos with Sydney time, street address and coordinates</p>
          </div>
          {allowed ? (
            <button type="button" className="ast-primary" onClick={() => setChoiceOpen(true)}>
              <CameraOutlined /> Take photo
            </button>
          ) : null}
        </header>

        {!allowed ? (
          <section className="ast-panel">
            <p>Camera is available to staff and admin.</p>
          </section>
        ) : (
          <>
            <section className="ast-metrics">
              {metrics.map(([label, value, tone]) => (
                <article key={label} className={`ast-metric ${tone}`.trim()}>
                  <strong>{value}</strong>
                  <span>{label}</span>
                </article>
              ))}
            </section>

            <nav className="ast-tabs" aria-label="Camera galleries">
              <button
                type="button"
                className={galleryTab === 'app' ? 'active' : ''}
                onClick={() => setGalleryTab('app')}
              >
                <CloudOutlined /> In the app ({photos.length})
              </button>
              <button
                type="button"
                className={galleryTab === 'phone' ? 'active' : ''}
                onClick={() => setGalleryTab('phone')}
              >
                <MobileOutlined /> On this phone ({phonePhotos.length})
              </button>
            </nav>

            <section className="ast-panel">
              <div className="ast-toolbar">
                <h2>{galleryTab === 'app' ? 'Saved in Service360' : 'Saved on this phone only'}</h2>
              </div>

              {galleryTab === 'app' ? (
                loading ? (
                  <div style={{ padding: 32, textAlign: 'center' }}>
                    <Spin />
                  </div>
                ) : photos.length === 0 ? (
                  <div className="fp-empty">
                    <Empty description="No photos saved in the app yet" />
                  </div>
                ) : (
                  <Image.PreviewGroup>
                    <div className="fp-gallery">
                      {photos.map((photo) => (
                        <PhotoCard
                          key={photo.id}
                          url={photo.url}
                          name={isAdmin ? photo.takenBy || 'Staff' : undefined}
                          when={formatSydney(photo.createdAt)}
                          address={photo.address}
                          photoId={photo.id}
                          canCopyToLibrary={isAdmin}
                          onDelete={() => void removePhoto(photo.id)}
                        />
                      ))}
                    </div>
                  </Image.PreviewGroup>
                )
              ) : phonePhotos.length === 0 ? (
                <div className="fp-empty">
                  <Empty description="No photos kept on this phone yet" />
                </div>
              ) : (
                <Image.PreviewGroup>
                  <div className="fp-gallery">
                    {phonePhotos.map((photo) => (
                      <PhotoCard
                        key={photo.id}
                        url={photo.url}
                        when={formatSydney(photo.createdAt)}
                        canCopyToLibrary={isAdmin}
                        onDelete={() => void removePhone(photo.id)}
                      />
                    ))}
                  </div>
                </Image.PreviewGroup>
              )}
            </section>
          </>
        )}

        <CameraSaveChoice
          visible={choiceOpen}
          busy={false}
          onCancel={() => setChoiceOpen(false)}
          onChoose={chooseTarget}
        />
        <input
          ref={appCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ position: 'fixed', left: 0, top: 0, width: 1, height: 1, opacity: 0 }}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            if (!chosen) return;
            const hide = message.loading('Saving the photo in the app...', 0);
            void saveInApp(chosen)
              .then(() => message.success('Photo saved in the app'))
              .catch((error: any) => message.error(error?.message || 'Could not save the photo'))
              .finally(() => {
                hide();
                if (appCameraRef.current) appCameraRef.current.value = '';
              });
          }}
        />
      </div>
      {phoneOpen && phoneRequest ? (
        <PhoneCamera
          request={phoneRequest}
          saveTo={phoneSave}
          onSaved={(saved) => {
            setPhotos((prev) => [{ ...saved, takenBy: profile?.fullName || profile?.username || '' }, ...prev]);
            setGalleryTab('app');
          }}
          onClose={() => setPhoneOpen(false)}
        />
      ) : null}
    </Layout>
  );
};

export default FieldPhotosPage;
