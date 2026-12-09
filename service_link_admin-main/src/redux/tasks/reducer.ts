import actions from './actions'

const initialState: any = {
    rows: [],
    count: 0,
    loading: false,
    success: false,
    row: {},
    info: {},
    loadingAction: false,
    Id: null,
    modalType: null,
    services: [],
    reportTemplates:[]
}

const hawbReducer = (state = initialState, action: any) => {
    switch (action.type) {
        case actions.GET_DATA:
            return {
                ...state,
                success: false,
                loading: true
            }
        case actions.GET_DATA_SUCCESS:
            return {
                ...state,
                loading: false,
                rows: action.payload.data.rows,
                count: action.payload.data.count
            }
        case actions.GET_DATA_FAILURE:
            return {
                ...state,
                loadingAction: false,
                loading: false,
                success: false,
            }
        case actions.SAVE_INTO_FAILURE:
            return {
                ...state,
                loadingAction: false,
                loading: false,
                success: false,
            }
        case actions.GET_DATA_INIT_SUCCESS:
            const data = action?.payload?.data;
            return {
                ...state,
                loading: false,
                reportTemplates: data?.reportTemplates
            }
        case actions.CLEAR_DATA:
            return {
                ...initialState,
            }
        case actions.MODAL: {
            const payload =
                action.payload && typeof action.payload === 'object'
                    ? action.payload
                    : { modalType: null, row: null };
            return {
                ...state,
                modalType: payload.modalType ?? null,
                row: payload.row ?? null,
            };
        }

        case actions.GET_INFO_SUCCESS:
            return {
                ...state,
                info: action.payload.data,
            }
        case actions.SAVE_INTO:
            return {
                ...state,
                loadingAction: true,
                success: false,
                isSaveAdd: action?.isSaveContinue,
                loading: action.payload?.actionName === 'Delete' ? true : false,
            }
        case actions.SAVE_INTO_SUCCESS:
            return {
                ...state,
                loadingAction: false,
                success: true,
                modalType: state.isSaveAdd ? state.modalType : null,
                isSaveAdd: false,
            }
        default:
            return state
    }
}

export default hawbReducer
