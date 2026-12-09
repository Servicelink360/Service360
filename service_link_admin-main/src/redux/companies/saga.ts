import serviceType from '@app/constants/serviceType'
import { ListResponse } from '@app/interfaces/ICommon'
import { callAPI } from '@app/lib/helpers/api'
import { all, fork, put, takeEvery } from '@redux-saga/core/effects'
import { notificationComponent } from '@app/components/common/Notification/index'
import errorCode from '@app/constants/errorCode'
import endPoint from '@app/constants/endPoint'
import actions from './actions'
import intl from '@app/lib/helpers/intlProvider'
import actionType from '../../constants/actionType'
import method from '../../constants/method'

function* getData() {
    yield takeEvery(actions.GET_DATA, function* ({ payload }: any) {
        try {
            const response: ListResponse<any> = yield callAPI(
                serviceType.COMMON,
                endPoint.COMPANIES,
                'GET',
                payload,
            )
            if (response?.code === errorCode.SUCCESS) {
                yield put({
                    type: actions.GET_DATA_SUCCESS,
                    payload: { data: response?.data },
                })
                return
            }
            yield put({ type: actions.GET_DATA_FAILURE })
            notificationComponent('error', 3, response.message, '')
        } catch (error) {
            notificationComponent('error', 3, error?.message, '')
            yield put({ type: actions.GET_DATA_FAILURE })
        }
    })
}

function* saveInto({ payload }: any) {
    try {
        const { actionName, data } = payload
        let response: ListResponse<any> = { data: null, code: null, message: '' }
        switch (actionName) {
            case actionType.ADD:
                response = yield callAPI(serviceType.COMMON, endPoint.COMPANIES, method.POST, data)
                break
            case actionType.UPDATE:
                response = yield callAPI(
                    serviceType.COMMON,
                    `${endPoint.COMPANIES}/${data.id}`,
                    method.PATCH,
                    data,
                )
                break
            case actionType.DELETE:
                response = yield callAPI(
                    serviceType.COMMON,
                    `${endPoint.COMPANIES}/${data.id}`,
                    method.DELETE,
                    {},
                )
                break
            case actionType.PURGE:
                response = yield callAPI(
                    serviceType.COMMON,
                    `${endPoint.COMPANIES}/${data.id}/purge`,
                    method.DELETE,
                    {},
                )
                break
            case actionType.RESTORE:
                response = yield callAPI(
                    serviceType.COMMON,
                    `${endPoint.COMPANIES}/${data.id}/restore`,
                    method.PATCH,
                    {},
                )
                break
            default:
                break
        }
        if (response != null && response.code === 1) {
            yield put({ type: actions.SAVE_INTO_SUCCESS })
            notificationComponent('success', 3, intl.formatMessage({ id: 'notification.success' }), '')
        } else {
            notificationComponent('error', 3, response?.message, '')
            yield put({ type: actions.SAVE_INTO_FAILURE })
        }
    } catch (error) {
        notificationComponent('error', 3, error?.message, '')
        yield put({ type: actions.SAVE_INTO_FAILURE })
    }
}

export default function* rootSaga() {
    yield all([fork(getData), takeEvery(actions.SAVE_INTO, saveInto)])
}
