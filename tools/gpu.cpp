#include <d3d11.h>
#include <dxgi1_6.h>
#include <wrl/client.h>
#include <cstdio>
#include <cstring>
using Microsoft::WRL::ComPtr;

struct Geometry {
    UINT width, height, columns, rows, step, rx, ry, firstRow;
};

struct Matcher {
    ComPtr<ID3D11Device> device;
    ComPtr<ID3D11DeviceContext> context;
    ComPtr<ID3D11ComputeShader> shader;
    bool attempted = false;

    bool initialize(const void* code, size_t length) {
        if (attempted) return shader.Get()!=nullptr;
        attempted=true;
        ComPtr<IDXGIFactory6> factory;
        ComPtr<IDXGIAdapter1> adapter;
        if (SUCCEEDED(CreateDXGIFactory1(IID_PPV_ARGS(&factory)))) {
            factory->EnumAdapterByGpuPreference(0,DXGI_GPU_PREFERENCE_HIGH_PERFORMANCE,IID_PPV_ARGS(&adapter));
        }
        const D3D_FEATURE_LEVEL level=D3D_FEATURE_LEVEL_11_0;
        if (FAILED(D3D11CreateDevice(adapter.Get(),adapter?D3D_DRIVER_TYPE_UNKNOWN:D3D_DRIVER_TYPE_HARDWARE,
            nullptr,0,&level,1,D3D11_SDK_VERSION,&device,nullptr,&context))) return false;
        if (FAILED(device->CreateComputeShader(code,length,nullptr,&shader))) return false;
        DXGI_ADAPTER_DESC1 desc={};
        if (adapter && SUCCEEDED(adapter->GetDesc1(&desc)))
            fwprintf(stderr,L"ECS3D Direct3D 11: %ls\n",desc.Description);
        return true;
    }

    bool run(Geometry geometry, const void* left, const void* right, void* output) {
        D3D11_BUFFER_DESC desc={};
        desc.ByteWidth=geometry.width*geometry.height*16;
        desc.BindFlags=D3D11_BIND_SHADER_RESOURCE;
        desc.MiscFlags=D3D11_RESOURCE_MISC_BUFFER_STRUCTURED;
        desc.StructureByteStride=16;
        ComPtr<ID3D11ShaderResourceView> inputs[2];
        for (int i=0;i<2;i++) {
            D3D11_SUBRESOURCE_DATA data={i?right:left,0,0};
            ComPtr<ID3D11Buffer> buffer;
            if (FAILED(device->CreateBuffer(&desc,&data,&buffer)) ||
                FAILED(device->CreateShaderResourceView(buffer.Get(),nullptr,&inputs[i]))) return false;
        }
        desc.ByteWidth=geometry.columns*geometry.rows*16;
        desc.BindFlags=D3D11_BIND_UNORDERED_ACCESS;
        ComPtr<ID3D11Buffer> result, staging, constants;
        ComPtr<ID3D11UnorderedAccessView> target;
        if (FAILED(device->CreateBuffer(&desc,nullptr,&result)) ||
            FAILED(device->CreateUnorderedAccessView(result.Get(),nullptr,&target))) return false;
        desc.BindFlags=desc.MiscFlags=desc.StructureByteStride=0;
        desc.Usage=D3D11_USAGE_STAGING;
        desc.CPUAccessFlags=D3D11_CPU_ACCESS_READ;
        if (FAILED(device->CreateBuffer(&desc,nullptr,&staging))) return false;
        D3D11_BUFFER_DESC cb={};
        cb.ByteWidth=sizeof(Geometry);
        cb.BindFlags=D3D11_BIND_CONSTANT_BUFFER;
        if (FAILED(device->CreateBuffer(&cb,nullptr,&constants))) return false;
        ID3D11ShaderResourceView* views[]={inputs[0].Get(),inputs[1].Get()};
        context->CSSetShader(shader.Get(),nullptr,0);
        context->CSSetShaderResources(0,2,views);
        context->CSSetUnorderedAccessViews(0,1,target.GetAddressOf(),nullptr);
        context->CSSetConstantBuffers(0,1,constants.GetAddressOf());
        // Bound individual dispatches even for large search radii.
        for (geometry.firstRow=0;geometry.firstRow<geometry.rows;geometry.firstRow+=8) {
            context->UpdateSubresource(constants.Get(),0,nullptr,&geometry,0,0);
            context->Dispatch((geometry.columns+7)/8,1,1);
        }
        context->ClearState();
        context->CopyResource(staging.Get(),result.Get());
        D3D11_MAPPED_SUBRESOURCE mapped={};
        if (FAILED(context->Map(staging.Get(),0,D3D11_MAP_READ,0,&mapped))) return false;
        memcpy(output,mapped.pData,desc.ByteWidth);
        context->Unmap(staging.Get(),0);
        return true;
    }
};

extern "C" int ecs_match(const void* code,size_t length,const Geometry* geometry,
                         const void* left,const void* right,void* output) {
    static thread_local Matcher matcher;
    return matcher.initialize(code,length) && matcher.run(*geometry,left,right,output);
}
